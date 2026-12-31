"""edition.prepare: check an uploaded PDF, then make page images and text.

Two passes so that staff are not kept waiting: every page gets its preview and
thumbnail first (seconds), then its text (minutes). The file stays CHECKING
until both are done; textQuality stays NULL until a page's text has been read.
"""

import json
import logging
import os
import time
import unicodedata
from contextlib import contextmanager

from .db import one
from .errors import WorkerError
from .extract import extract_page
from .messages import issue
from .pdf import sha256_file
from .preflight import preflight
from .render import render_pages

log = logging.getLogger("azt_worker")

_UPSERT = """
    INSERT INTO "EditionPage"
      ("fileId", "pageNumber", "widthPt", "heightPt", rotation, "textContent", "textQuality", state)
    VALUES (:file, :n, :width, :height, :rotation, :text, :quality, :state)
    ON CONFLICT ("fileId", "pageNumber") DO UPDATE SET
      "widthPt" = EXCLUDED."widthPt", "heightPt" = EXCLUDED."heightPt", rotation = EXCLUDED.rotation,
      "textContent" = EXCLUDED."textContent", "textQuality" = EXCLUDED."textQuality",
      state = EXCLUDED.state, "updatedAt" = now()"""


class _Abandoned(Exception):
    """Staff cancelled or replaced the file while we were working on it."""


# Failures that say nothing about the file: retry the job instead of blaming a page.
def _is_ours(error: Exception) -> bool:
    return isinstance(error, (OSError, MemoryError)) or getattr(error, "code", None) == "OCR_UNAVAILABLE"


def handle(ctx) -> None:
    try:
        _prepare(ctx, ctx.job["payload"]["fileId"])
    except _Abandoned:
        log.info("job %s: file is no longer being checked", ctx.job["id"])


def _prepare(ctx, file_id: int) -> None:
    row = one(ctx.con, 'SELECT "editionId", state, sha256, size FROM "EditionFile" WHERE id = :id', id=file_id)
    if not row or row["state"] != "CHECKING":
        return
    prefix = f"editions/{row['editionId']}/files/{file_id}"
    started = time.monotonic()
    path = os.path.join(ctx.tmp, "source.pdf")
    ctx.storage.download(f"{prefix}/source.pdf", path)
    sha = sha256_file(path)
    if os.path.getsize(path) != row["size"] or (row["sha256"] and sha != row["sha256"]):
        return _finish(ctx, file_id, "REJECTED", [issue("CHECKSUM_MISMATCH", "error")])

    # Duplicate detection renders every page, so it waits until the previews are up.
    checked = preflight(path, check_duplicates=False)
    _raise_internal(checked)
    fatal = [i for i in checked.issues if i.severity == "error" and i.page is None]
    if fatal or not checked.pages:
        found = [_as_issue(i, "error") for i in checked.issues if i.severity == "error"]
        return _finish(ctx, file_id, "REJECTED", found or [issue("NO_USABLE_PAGE", "error")])

    with _writing(ctx, file_id) as con:
        con.run('UPDATE "EditionFile" SET "pageCount" = :n, "updatedAt" = now() '
                "WHERE id = :id AND state = 'CHECKING'", n=checked.page_count, id=file_id)

    infos = {p.page: p for p in checked.pages}
    failed: list[dict] = []
    ready = []
    for n in range(1, checked.page_count + 1):
        ctx.check()
        info = infos.get(n)
        if info:
            try:
                made = render_pages(path, ctx.tmp, [n])[0]
            except Exception as e:
                if _is_ours(e):
                    raise
                failed.append(issue("PAGE_NOT_RENDERED", "warning", n))
                info = None
        if info:
            for name, kind in ((made["preview"], "preview"), (made["thumbnail"], "thumb")):
                ctx.storage.upload_jpeg(f"{prefix}/pages/{n}/{kind}.jpg", os.path.join(ctx.tmp, name))
                os.remove(os.path.join(ctx.tmp, name))
            ready.append(n)
        _save_page(ctx, file_id, n, info)
    log.info("job %s: previews for %d/%d pages after %.1f s",
             ctx.job["id"], len(ready), checked.page_count, time.monotonic() - started)

    for n in ready:
        ctx.check()
        try:
            result = extract_page(path, n, cache_dir=ctx.settings.cache_dir, source_sha256=sha)
            text, quality = page_text(result)
        except Exception as e:
            if _is_ours(e):
                raise
            log.warning("job %s: page %d text failed: %s", ctx.job["id"], n, getattr(e, "code", type(e).__name__))
            failed.append(issue("TEXT_NOT_READ", "warning", n))
            text, quality = None, "NONE"
        _save_page(ctx, file_id, n, infos[n], text, quality)
    log.info("job %s: text after %.1f s", ctx.job["id"], time.monotonic() - started)

    ctx.check()
    full = preflight(path)
    _raise_internal(full)
    # A page that preflight could not read is a warning once other pages work.
    found = [_as_issue(i, "warning", full.duplicate_groups) for i in full.issues] + failed
    if not ready:
        found = [{**i, "severity": "error"} for i in found] or [issue("NO_USABLE_PAGE", "error")]
    _finish(ctx, file_id, "READY" if ready else "REJECTED", found)


def page_text(result: dict) -> tuple[str | None, str]:
    """A page's text in reading order, and where most of it came from."""
    regions = [r for r in result["regions"] if r["text"]]
    text = unicodedata.normalize("NFC", "\n\n".join(r["text"] for r in regions)).replace("\x00", "")
    if not text:
        return None, "NONE"
    by_ocr = sum(len(r["text"]) for r in regions if r["method"] == "ocr")
    return text, "OCR" if 2 * by_ocr > sum(len(r["text"]) for r in regions) else "TEXT"


def _raise_internal(result) -> None:
    """preflight() turns its own crashes into an issue; that is not the file's fault."""
    if any(i.code == "INTERNAL" for i in result.issues):
        raise WorkerError("INTERNAL", "preflight failed")


def _as_issue(found, severity: str, duplicate_groups=()) -> dict:
    code = "NOT_A_PDF" if found.code == "NOT_PDF" else found.code
    other = next((g[0] for g in duplicate_groups if found.page in g), None)
    return issue(code, severity, found.page, other=other)


@contextmanager
def _writing(ctx, file_id):
    """ctx.write(), but only while the file is still being checked."""
    with ctx.write() as con:
        if not con.run('SELECT 1 FROM "EditionFile" WHERE id = :id AND state = \'CHECKING\'', id=file_id):
            raise _Abandoned
        yield con


def _save_page(ctx, file_id, n, info, text=None, quality=None) -> None:
    with _writing(ctx, file_id) as con:
        con.run(
            _UPSERT, file=file_id, n=n, width=info and info.width_pt, height=info and info.height_pt,
            rotation=info.rotation if info else 0, text=text, quality=quality,
            state="READY" if info else "FAILED",
        )


def _finish(ctx, file_id: int, state: str, issues: list[dict]) -> None:
    with _writing(ctx, file_id) as con:
        con.run('UPDATE "EditionFile" SET state = :state, issues = CAST(:issues AS jsonb), '
                '"checkedAt" = now(), "updatedAt" = now() WHERE id = :id AND state = \'CHECKING\'',
                state=state, issues=json.dumps(issues, ensure_ascii=False), id=file_id)
    log.info("file %s: %s with %d issue(s)", file_id, state, len(issues))
