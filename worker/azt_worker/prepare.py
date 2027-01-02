"""edition.prepare: check an uploaded PDF, then make page images and text.

Two passes so that staff are not kept waiting: every page gets its preview and
thumbnail first (seconds), then its text (minutes). The file stays CHECKING
until both are done; textQuality stays NULL until a page's text has been read.
"""

import json
import logging
import os
import re
import time
import unicodedata
from contextlib import closing, contextmanager
from datetime import timedelta, timezone
from dataclasses import replace
from multiprocessing import get_context

import pypdfium2 as pdfium
import pypdfium2.raw as raw

from . import intake
from .db import one
from .errors import WorkerError
from .extract import extract_page
from .messages import issue
from .pdf import open_pdf, sha256_file
from .preflight import preflight
from .render import render_pages

log = logging.getLogger("azt_worker")

_UPSERT = """
    INSERT INTO "EditionPage"
      ("fileId", "pageNumber", "widthPt", "heightPt", rotation, "textContent", "textQuality", state, "printLabel")
    VALUES (:file, :n, :width, :height, :rotation, :text, :quality, :state, :label)
    ON CONFLICT ("fileId", "pageNumber") DO UPDATE SET
      "widthPt" = EXCLUDED."widthPt", "heightPt" = EXCLUDED."heightPt", rotation = EXCLUDED.rotation,
      "textContent" = EXCLUDED."textContent", "textQuality" = EXCLUDED."textQuality",
      "printLabel" = COALESCE("EditionPage"."printLabel", EXCLUDED."printLabel"),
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
    row = one(ctx.con, '''
        SELECT f."editionId", f.state, f.sha256, f.size, f.kind, f."scanStatus",
               f."createdById", f."exportForId", e."expectedPages", e."startDate", e."endDate"
        FROM "EditionFile" f JOIN "Edition" e ON e.id = f."editionId" WHERE f.id = :id
    ''', id=file_id)
    if not row or row["state"] != "CHECKING":
        return
    prefix = f"editions/{row['editionId']}/files/{file_id}"
    started = time.monotonic()
    suffix = {"PDF": "pdf", "QUARK": "quark", "BUNDLE": "zip", "TEXT": "txt"}[row["kind"]]
    source = os.path.join(ctx.tmp, f"source.{suffix}")
    path = os.path.join(ctx.tmp, "source.pdf")
    ctx.storage.download(f"{prefix}/source.{suffix}", source)
    source_hash = sha256_file(source)
    if os.path.getsize(source) != row["size"] or (row["sha256"] and source_hash != row["sha256"]):
        return _finish(ctx, file_id, "REJECTED", [issue("CHECKSUM_MISMATCH", "error")])
    evidence = None
    try:
        checked_before = row["scanStatus"] == "CLEAN" or (row["scanStatus"] == "NOT_SCANNED"
                         and not ctx.settings.clamd_socket and not ctx.settings.scan_required)
        scan_status = row["scanStatus"] if checked_before else intake.scan(
            source, ctx.settings.clamd_socket, ctx.settings.scan_required)
        with _writing(ctx, file_id) as con:
            con.run('UPDATE "EditionFile" SET "scanStatus" = :status WHERE id = :id', id=file_id, status=scan_status)
        for status, code in (("UNAVAILABLE", "SCAN_UNAVAILABLE"), ("INFECTED", "MALWARE_FOUND")):
            if scan_status == status:
                return _finish(ctx, file_id, "REJECTED", [issue(code, "error")])
        if not intake.source_signature(source, row["kind"]):
            return _finish(ctx, file_id, "REJECTED", [issue("NOT_A_PDF" if row["kind"] == "PDF" else "BAD_SOURCE_SIGNATURE", "error")])
        if row["kind"] == "QUARK":
            return _finish(ctx, file_id, "NEEDS_EXPORT", [], creator=row["createdById"])
        if row["kind"] == "TEXT":
            with open(source, "rb") as text:
                evidence = {"text": intake.read_text(text)}
            return _finish(ctx, file_id, "ARCHIVED", [], evidence=evidence)
        if row["kind"] == "BUNDLE":
            rows, errors = intake.bundle(source, path)
            if errors:
                return _finish(ctx, file_id, "REJECTED", [
                    issue("MANIFEST_ROW", "error", line=line) | {"line": line, "messageHi": f"पंक्ति {line}। {message}"}
                    for line, message in errors])
            evidence = {"manifest": rows}
    except WorkerError as e:
        return _finish(ctx, file_id, "REJECTED", [issue(e.code, "error")])

    # Duplicate detection renders every page, so it waits until the previews are up.
    checked = preflight(path, check_duplicates=False)
    _raise_internal(checked)
    fatal = [i for i in checked.issues if i.severity == "error" and i.page is None]
    if fatal or not checked.pages:
        found = [_as_issue(i, "error") for i in checked.issues if i.severity == "error"]
        return _finish(ctx, file_id, "REJECTED", found or [issue("NO_USABLE_PAGE", "error")])
    if row["expectedPages"] and checked.page_count != row["expectedPages"]:
        return _finish(ctx, file_id, "REJECTED", [issue("PAGE_COUNT_DIFFERS", "error",
                       expected=row["expectedPages"], actual=checked.page_count)])

    sha = checked.sha256
    if row["kind"] == "BUNDLE":
        ctx.storage.upload_pdf(f"{prefix}/source.pdf", path)
    with _writing(ctx, file_id) as con:
        con.run('''UPDATE "EditionFile" SET "pageCount" = :n, validation = 'VALIDATED',
                   "pdfSha256" = :hash, "pdfSize" = :size, evidence = CAST(:evidence AS jsonb),
                   "updatedAt" = now() WHERE id = :id''', n=checked.page_count, id=file_id,
                hash=sha, size=checked.size_bytes, evidence=json.dumps(evidence, ensure_ascii=False) if evidence else None)

    checkpoints = {n: (state, quality) for n, state, quality in ctx.con.run(
        'SELECT "pageNumber", state, "textQuality" FROM "EditionPage" WHERE "fileId" = :id', id=file_id)}
    infos = {p.page: p for p in checked.pages}
    failed: list[dict] = []
    ready = []
    for n in range(1, checked.page_count + 1):
        ctx.check()
        if checkpoints.get(n, (None,))[0] == "READY":
            ready.append(n)
            continue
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

    pending = [n for n in ready if not checkpoints.get(n, (None, None))[1]]
    failed.extend(issue("TEXT_NOT_READ", "warning", n) for n in ready
                  if checkpoints.get(n, (None, None))[1] == "NONE")
    with closing(_read_pages(ctx, file_id, path, pending, sha)) as results:
        for n, (text, quality, label, error) in results:
            if quality == "NONE":
                failed.append(issue("TEXT_NOT_READ", "warning", n))
                if error:
                    log.warning("job %s: page %d text failed: %s", ctx.job["id"], n, error)
            if not infos[n].print_label:
                infos[n].print_label = label
            _save_page(ctx, file_id, n, infos[n], text, quality)
    failed.sort(key=lambda item: (item["code"] == "TEXT_NOT_READ", item.get("page", 0)))
    log.info("job %s: text after %.1f s", ctx.job["id"], time.monotonic() - started)

    ctx.check()
    full = preflight(path)
    _raise_internal(full)
    # A page that preflight could not read is a warning once other pages work.
    found = [_as_issue(i, "warning", full.duplicate_groups) for i in full.issues
             if i.code not in ("MISSING_PAGE_LABEL", "REPEATED_PAGE_LABEL")] + failed
    if not ready:
        found = [{**i, "severity": "error"} for i in found] or [issue("NO_USABLE_PAGE", "error")]
        return _finish(ctx, file_id, "REJECTED", found)
    found += _month_warnings(ctx, file_id, row["startDate"], row["endDate"])
    found += _label_warnings(ctx, file_id)
    public_path = os.path.join(ctx.tmp, "public.pdf")
    _public_pdf(path, public_path)
    ctx.check()
    ctx.storage.upload_pdf(f"{prefix}/public.pdf", public_path)
    _finish(ctx, file_id, "READY", found, creator=row["createdById"],
            pages=checked.page_count, public_hash=sha256_file(public_path))


def _read_page(path, n, config, cache_dir, sha):
    try:
        result = extract_page(path, n, config=config, cache_dir=cache_dir, source_sha256=sha)
        return (*page_text(result), _print_label(result), None)
    except Exception as error:
        if _is_ours(error):
            raise RuntimeError(getattr(error, "code", type(error).__name__)) from None
        return None, "NONE", None, getattr(error, "code", type(error).__name__)


def _read_pages(ctx, file_id, path, pages, sha):
    workers = min(len(pages), max(1, min(ctx.extraction.ocr_workers, 2)))
    if workers <= 1:
        for n in pages:
            ctx.check()
            yield n, _read_page(path, n, ctx.extraction, ctx.settings.cache_dir, sha)
        return
    config = replace(ctx.extraction, ocr_workers=1)
    # PDFium is not thread-safe. Each process owns just one page at a time.
    with get_context("spawn").Pool(workers) as pool:
        waiting = iter(pages)
        active = {}

        def submit(n):
            active[n] = pool.apply_async(_read_page, (path, n, config, ctx.settings.cache_dir, sha))

        for _ in range(workers):
            submit(next(waiting))
        while active:
            ctx.check()
            if not one(ctx.con, """SELECT 1 FROM "EditionFile" WHERE id = :id AND state = 'CHECKING'""", id=file_id):
                raise _Abandoned
            finished = [n for n, result in active.items() if result.ready()]
            for n in finished:
                yield n, active.pop(n).get()
                following = next(waiting, None)
                if following is not None:
                    submit(following)
            if not finished:
                time.sleep(0.25)


def _print_label(result):
    for region in result["regions"]:
        for line in region["lines"]:
            if line["bbox"][1] <= .10 or line["bbox"][3] >= .90:
                match = re.fullmatch(r"(?:पृष्ठ|पेज|page)\s*[-:]?\s*(\d{1,3})", line["text"].strip(), re.I)
                if match:
                    return match[1]
    return None


def _label_warnings(ctx, file_id):
    rows = ctx.con.run('SELECT "pageNumber", "printLabel" FROM "EditionPage" WHERE "fileId" = :id ORDER BY "pageNumber"', id=file_id)
    labels = [label for _, label in rows if label]
    return [issue("MISSING_PAGE_LABEL" if not label else "REPEATED_PAGE_LABEL", "warning", page)
            for page, label in rows if not label or labels.count(label) > 1]


def _public_pdf(path, output):
    with open_pdf(path) as source, pdfium.PdfDocument.new() as copy:
        copy.import_pages(source)
        for page in copy:
            for i in reversed(range(raw.FPDFPage_GetAnnotCount(page.raw))):
                if not raw.FPDFPage_RemoveAnnot(page.raw, i):
                    raise WorkerError("PUBLIC_PDF_FAILED", "could not remove PDF annotation")
            page.close()
        copy.save(output)


_MONTHS = (
    "जनवरी|january", "फरवरी|फ़रवरी|february", "मार्च|march", "अप्रैल|april", "मई|may",
    "जून|june", "जुलाई|july", "अगस्त|august", "सितंबर|सितम्बर|september",
    "अक्टूबर|अक्तूबर|october", "नवंबर|नवम्बर|november", "दिसंबर|दिसम्बर|december",
)


def _month_warnings(ctx, file_id, start, end):
    if not start or not end:
        return []
    editorial = timezone(timedelta(hours=5, minutes=30))
    start, end = [(date if date.tzinfo else date.replace(tzinfo=timezone.utc)).astimezone(editorial) for date in (start, end)]
    last = end - timedelta(milliseconds=1)
    first_month = 12 * start.year + start.month - 1
    last_month = 12 * last.year + last.month - 1
    dates = {month % 12 + 1 for month in range(first_month, min(last_month + 1, first_month + 12))}
    for (text,) in ctx.con.run('SELECT "textContent" FROM "EditionPage" WHERE "fileId" = :id '
                               'AND "textContent" IS NOT NULL ORDER BY "pageNumber" LIMIT 1', id=file_id):
        masthead = text.splitlines()[:4]
        for line in masthead:
            for number, names in enumerate(_MONTHS, 1):
                if number not in dates and re.search(rf"(?<!\d)\d{{1,2}}\s+(?:{names})\s+\d{{4}}(?!\d)", line, re.I):
                    return [issue("MONTH_DIFFERS", "warning")]
    return []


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
        if not con.run("""SELECT 1 FROM "EditionFile" WHERE id = :id AND state = 'CHECKING' FOR UPDATE""", id=file_id):
            raise _Abandoned
        yield con


def _save_page(ctx, file_id, n, info, text=None, quality=None) -> None:
    with _writing(ctx, file_id) as con:
        con.run(
            _UPSERT, file=file_id, n=n, width=info and info.width_pt, height=info and info.height_pt,
            rotation=info.rotation if info else 0, text=text, quality=quality,
            state="READY" if info else "FAILED", label=info.print_label if info else None,
        )


def _finish(ctx, file_id: int, state: str, issues: list[dict], *,
            evidence=None, creator=None, pages=0, public_hash=None) -> None:
    with _writing(ctx, file_id) as con:
        con.run('''UPDATE "EditionFile" SET state = :state, issues = CAST(:issues AS jsonb),
                   validation = :validation, evidence = COALESCE(CAST(:evidence AS jsonb), evidence),
                   "publicPdf" = :public_pdf, "publicPdfSha256" = :public_hash, "checkedAt" = now(), "updatedAt" = now()
                   WHERE id = :id AND state = 'CHECKING' ''',
                state=state, validation="REJECTED" if state == "REJECTED" else "VALIDATED",
                issues=json.dumps(issues, ensure_ascii=False), id=file_id, public_pdf=bool(public_hash), public_hash=public_hash,
                evidence=json.dumps(evidence, ensure_ascii=False) if evidence else None)
        if state == "NEEDS_EXPORT":
            con.run('''INSERT INTO "ImportRun" ("editionFileId", "createdById", state, "updatedAt")
                       VALUES (:id, :creator, 'NEEDS_EXPORT', now())''', id=file_id, creator=creator)
        elif state == "READY":
            _queue_import(con, file_id, creator, pages)
        elif state == "REJECTED":
            con.run('''UPDATE "ImportRun" SET state = 'NEEDS_EXPORT', "updatedAt" = now()
                       WHERE state = 'PREFLIGHT' AND "editionFileId" =
                        (SELECT "exportForId" FROM "EditionFile" WHERE id = :id)''', id=file_id)
        ctx.complete(con)
    log.info("file %s: %s with %d issue(s)", file_id, state, len(issues))


def _queue_import(con, file_id, creator, pages):
    # _finish holds the file row lock, including across a retry of preparation.
    if one(con, 'SELECT id FROM "ImportRun" WHERE "editionFileId" = :id LIMIT 1', id=file_id):
        return
    if one(con, """SELECT 1 AS off FROM "EditionFile" WHERE id = :id AND "intakeMetadata"->>'autoDivide' = 'false' """, id=file_id):
        return
    archive = one(con, 'SELECT "exportForId" FROM "EditionFile" WHERE id = :id', id=file_id)["exportForId"]
    if archive:
        run = one(con, '''UPDATE "ImportRun" SET "editionFileId" = :id, state = 'QUEUED', "updatedAt" = now()
                         WHERE "editionFileId" = :archive AND state = 'PREFLIGHT' RETURNING id''',
                  id=file_id, archive=archive)
        if not run:
            return
        con.run('''UPDATE "EditionFile" SET state = 'ARCHIVED', "updatedAt" = now()
                   WHERE id = :archive AND state = 'NEEDS_EXPORT' ''', archive=archive)
    else:
        run = one(con, '''INSERT INTO "ImportRun" ("editionFileId", "createdById", state, "updatedAt")
                          VALUES (:id, :creator, 'QUEUED', now()) RETURNING id''', id=file_id, creator=creator)
    con.run('''INSERT INTO "ImportPage" ("runId", "pageNumber", "updatedAt")
               SELECT :run, n, now() FROM generate_series(1, CAST(:pages AS int)) AS n''',
            run=run["id"], pages=pages)
    con.run('''INSERT INTO "Job" (type, "dedupeKey", payload, "createdById")
               SELECT 'import.page', 'import.page:' || CAST(:run AS text) || ':' || n,
                      jsonb_build_object('runId', CAST(:run AS int), 'pageNumber', n), :creator
               FROM generate_series(1, CAST(:pages AS int)) AS n''', run=run["id"], pages=pages, creator=creator)
