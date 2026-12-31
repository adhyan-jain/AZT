"""`import.page` and `import.assemble` (docs/jobs.md): pages -> review candidates."""

import json
import logging
import os
import re
import shutil

from . import __version__
from .db import one
from .errors import WorkerError
from .extract import extract_page
from .layout import DIGITS, analyse_page, read_graphics
from .messages import flag
from .pdf import get_page, open_pdf, sha256_file

log = logging.getLogger("azt_worker")

_LOCK_RUN = 'SELECT state, "editionFileId" FROM "ImportRun" WHERE id = :run FOR UPDATE'
_OPEN = ("QUEUED", "RUNNING")
_UNFINISHED = 'SELECT 1 FROM "ImportPage" WHERE "runId" = :run AND state IN (\'PENDING\', \'RUNNING\') LIMIT 1'

# The same upsert as the backend's `enqueue`, so a retried run gets assembled again.
_ENQUEUE = """
INSERT INTO "Job" (type, "dedupeKey", payload)
VALUES ('import.assemble', 'import.assemble:' || CAST(:run AS text), jsonb_build_object('runId', CAST(:run AS int)))
ON CONFLICT ("dedupeKey") DO UPDATE SET
  status = 'QUEUED', payload = EXCLUDED.payload, attempts = 0, "runAfter" = now(),
  "leasedBy" = NULL, "leaseUntil" = NULL, "heartbeatAt" = NULL, "lastError" = NULL,
  "finishedAt" = NULL, "updatedAt" = now()
WHERE "Job".status <> 'RUNNING' OR "Job"."leaseUntil" < now()
"""


def _key(run_id: int, number: int) -> str:
    return f"derived/imports/{run_id}/page-{number}.json"


def _locked_run(con, run_id: int) -> dict | None:
    run = one(con, _LOCK_RUN, run=run_id)
    return run if run and run["state"] in _OPEN else None


# ------------------------------------------------------------------ one page

def import_page(ctx) -> None:
    run_id, number = ctx.job["payload"]["runId"], ctx.job["payload"]["pageNumber"]
    with ctx.write() as con:
        run = _locked_run(con, run_id)
        if not run:
            return
        con.run('UPDATE "ImportRun" SET state = \'RUNNING\', "updatedAt" = now() WHERE id = :run AND state = \'QUEUED\'',
                run=run_id)
        con.run('UPDATE "ImportPage" SET state = \'RUNNING\', "updatedAt" = now() '
                'WHERE "runId" = :run AND "pageNumber" = :n AND state IN (\'PENDING\', \'RUNNING\')',
                run=run_id, n=number)
        if not con.row_count:
            return

    path, sha = _source(ctx, run["editionFileId"])
    error, layout, stats = None, None, None
    if path is None:
        error = "CHECKSUM_MISMATCH"
    else:
        try:
            layout = read_layout(path, number, ctx.settings.cache_dir, sha)
        except (OSError, MemoryError):
            raise
        except Exception as e:
            if getattr(e, "code", None) == "OCR_UNAVAILABLE":
                raise
            error = e.code if isinstance(e, WorkerError) else "LAYOUT_FAILED"
            log.warning("job %s: page %d failed: %s %s", ctx.job["id"], number, error, type(e).__name__)
    if layout:
        ctx.check()
        ctx.storage.put_json(_key(run_id, number), layout)
        items = layout["items"]
        stats = json.dumps({
            "items": len(items),
            "stories": sum(i["kind"] == "STORY" for i in items),
            "excluded": sum(bool(i["excluded"]) for i in items),
            "unresolved": sum(not i["excluded"] and i["kind"] == "UNCERTAIN" for i in items),
        })

    with ctx.write() as con:
        if not _locked_run(con, run_id):
            return
        con.run('UPDATE "ImportPage" SET state = :state, error = :error, stats = COALESCE(CAST(:stats AS jsonb), stats), '
                '"updatedAt" = now() WHERE "runId" = :run AND "pageNumber" = :n',
                state="FAILED" if error else "DONE", error=error, stats=stats, run=run_id, n=number)
        # The run lock is held, so exactly one of two last pages sees none left.
        if not con.run(_UNFINISHED, run=run_id):
            con.run(_ENQUEUE, run=run_id)
        ctx.complete(con)


def read_layout(path: str, number: int, cache_dir: str | None, sha: str) -> dict:
    result = extract_page(path, number, cache_dir=cache_dir, source_sha256=sha)
    doc = open_pdf(path)
    page = get_page(doc, number)
    try:
        graphics = read_graphics(page)
    finally:
        page.close()
    return analyse_page(result, graphics)


def _source(ctx, file_id: int) -> tuple[str | None, str]:
    """The issue PDF, kept in the cache so that 32 page jobs download it once."""
    row = one(ctx.con, 'SELECT "editionId", sha256, size FROM "EditionFile" WHERE id = :id', id=file_id)
    directory = os.path.join(ctx.settings.cache_dir, "sources") if ctx.settings.cache_dir else ctx.tmp
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, f"file-{file_id}-{(row['sha256'] or '')[:16]}.pdf")
    if row["sha256"] and os.path.exists(path) and os.path.getsize(path) == row["size"]:
        return path, row["sha256"]
    part = os.path.join(ctx.tmp, "source.pdf")
    ctx.storage.download(f"editions/{row['editionId']}/files/{file_id}/source.pdf", part)
    sha = sha256_file(part)
    if os.path.getsize(part) != row["size"] or (row["sha256"] and sha != row["sha256"]):
        return None, sha
    shutil.move(part, path)
    return path, sha


# ------------------------------------------------------------------- the run

def _words(title: str | None) -> set[str]:
    return {w for w in re.split(r"\W+", title or "") if len(w) > 1}


def join_pages(layouts: list[dict]) -> list[dict]:
    """All items of a run in page order, with repeated furniture excluded and
    continued stories joined. Printed page numbers are taken to be PDF pages."""
    items = [item | {"page": layout["page"]} for layout in sorted(layouts, key=lambda l: l["page"])
             for item in layout["items"]]

    # A short line at the same height on many pages is a running head or foot.
    seen: dict[tuple, set] = {}
    for item in items:
        if key := _furniture_key(item):
            seen.setdefault(key, set()).add(item["page"])
    for item in items:
        if (key := _furniture_key(item)) and len(seen[key]) >= 4:
            item["excluded"], item["kind"], item["flags"] = "FOLIO", "UNCERTAIN", [{"code": "FOLIO", "page": item["page"]}]

    live = [i for i in items if not i["excluded"]]
    joined: set[int] = set()

    def note(item, code):
        item["flags"] = item["flags"] + [{"code": code, "page": item["page"]}]

    for first in live:
        target = first.get("jump_to")
        if not target or id(first) in joined or target == first["page"]:
            continue
        there = [i for i in live if i["page"] == target and i is not first and id(i) not in joined]
        marked = [i for i in there if i.get("jump_from") == first["page"]]
        words = _words(first["title"])
        pool = marked or [i for i in there if words and 2 * len(words & _words(i["title"])) >= len(words)]
        if not pool:
            note(first, "CONTINUATION_UNMATCHED")
            continue
        rest = max(pool, key=lambda i: len(words & _words(i["title"])))
        if len(marked) != 1 or (words and not words & _words(rest["title"])):
            note(first, "CONTINUATION_DOUBTFUL")
            first["confidence"] = min(first["confidence"], 0.5)
        if rest["kind"] != first["kind"]:
            first["kind"] = "UNCERTAIN"
        first["blocks"] = first["blocks"] + [b | {"role": "BODY" if b["role"] == "HEADLINE" else b["role"]}
                                             for b in rest["blocks"]]
        joined.add(id(rest))
    for item in live:
        if item.get("jump_from") and id(item) not in joined:
            note(item, "CONTINUATION_UNMATCHED")
    return [i for i in items if id(i) not in joined]


def _furniture_key(item) -> tuple | None:
    if len(item["blocks"]) != 1:
        return None
    block = item["blocks"][0]
    top, bottom = block["bbox"][1], block["bbox"][3]
    words = re.sub(r"[\d\s\W]+", "", block["text"].translate(DIGITS))
    if not words or len(block["text"]) > 80 or (top > 0.1 and bottom < 0.9):
        return None
    return words, round(top * 25)


def _held(box, page) -> tuple:
    return (page, *(round(v, 3) for v in box))


def assemble(ctx) -> None:
    run_id = ctx.job["payload"]["runId"]
    run = one(ctx.con, 'SELECT state FROM "ImportRun" WHERE id = :run', run=run_id)
    if not run or run["state"] not in _OPEN or ctx.con.run(_UNFINISHED, run=run_id):
        return
    done = ctx.con.run('SELECT "pageNumber" FROM "ImportPage" WHERE "runId" = :run AND state = \'DONE\' '
                       'ORDER BY "pageNumber"', run=run_id)
    layouts = [ctx.storage.get_json(_key(run_id, n)) for (n,) in done]
    items = join_pages(layouts)
    ctx.check()

    with ctx.write() as con:
        if not _locked_run(con, run_id) or con.run(_UNFINISHED, run=run_id):
            return
        _write_candidates(con, run_id, items)
        failed = con.run('SELECT 1 FROM "ImportPage" WHERE "runId" = :run AND state = \'FAILED\' LIMIT 1', run=run_id)
        con.run('UPDATE "ImportRun" SET state = CAST(:state AS "ImportRunState"), "engineVersion" = :engine, '
                '"updatedAt" = now() WHERE id = :run',
                state="PARTIAL" if failed else "REVIEW_READY", engine=f"azt_worker/{__version__}", run=run_id)
        ctx.complete(con)
    log.info("job %s: run %d has %d candidates", ctx.job["id"], run_id, len(items))


def _write_candidates(con, run_id: int, items: list[dict]) -> None:
    """Replace what nobody has worked on; never change or repeat what somebody has."""
    reviewed = '"touchedAt" IS NOT NULL OR state NOT IN (\'NEEDS_REVIEW\', \'EXCLUDED\')'
    held = {_held(bbox, page) for page, bbox in con.run(
        'SELECT b."pageNumber", b.bbox FROM "CandidateBlock" b JOIN "Candidate" c ON c.id = b."candidateId" '
        f'WHERE c."runId" = :run AND ({reviewed})', run=run_id)}
    con.run(f'DELETE FROM "Candidate" WHERE "runId" = :run AND NOT ({reviewed})', run=run_id)

    for order, item in enumerate(items, 1):
        blocks = [b for b in item["blocks"] if _held(b["bbox"], b["page"]) not in held]
        if not blocks:
            continue
        flags = item["flags"] + ([{"code": item["excluded"], "page": item["page"]}]
                                 if item["excluded"] and not item["flags"] else [])
        if len(blocks) < len(item["blocks"]):
            flags = flags + [{"code": "PARTLY_REVIEWED", "page": item["page"]}]
        candidate = one(con, """
            INSERT INTO "Candidate" ("runId", state, kind, title, byline, confidence, flags, "order", "updatedAt")
            VALUES (:run, CAST(:state AS "CandidateState"), CAST(:kind AS "CandidateKind"), :title, :byline,
                    :confidence, CAST(:flags AS jsonb), :position, now()) RETURNING id""",
            run=run_id, state="EXCLUDED" if item["excluded"] else "NEEDS_REVIEW", kind=item["kind"],
            title=item["title"], byline=item["byline"], confidence=item["confidence"],
            flags=json.dumps([flag(f["code"], f.get("page")) for f in flags], ensure_ascii=False), position=order)
        for position, b in enumerate(blocks, 1):
            con.run("""
                INSERT INTO "CandidateBlock"
                  ("candidateId", "pageNumber", bbox, role, text, source, confidence, "order")
                VALUES (:candidate, :page, CAST(:bbox AS jsonb), CAST(:role AS "BlockRole"), :text,
                        CAST(:source AS "BlockSource"), :confidence, :position)""",
                candidate=candidate["id"], page=b["page"], bbox=json.dumps(b["bbox"]), role=b["role"],
                text=b["text"].replace("\x00", ""), source=b["source"], confidence=b["confidence"],
                position=position)
