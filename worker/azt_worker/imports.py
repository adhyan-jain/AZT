"""`import.page` and `import.assemble` (docs/jobs.md): pages -> review candidates."""

import json
import logging
import os
import re
import tempfile
import unicodedata

from . import __version__
from .db import one
from .errors import JobPaused, WorkerError
from .layout import DIGITS, analyse_page, banners, read_graphics
from .messages import flag

log = logging.getLogger("azt_worker")

_LOCK_RUN = 'SELECT state, "editionFileId", "createdAt" FROM "ImportRun" WHERE id = :run FOR UPDATE'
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
    if run and run["state"] == "PAUSED":
        raise JobPaused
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
        revision = {"source_hash": sha, "engine": __version__, "run_created": run["createdAt"].isoformat()}
        cached = ctx.storage.json_if_present(_key(run_id, number))
        try:
            if cached and all(cached.get(key) == value for key, value in revision.items()):
                layout = cached
            else:
                layout = read_layout(path, number, ctx.settings.cache_dir, sha, frozenset(), ctx.extraction)
        except (OSError, MemoryError):
            raise
        except Exception as e:
            if getattr(e, "code", None) == "OCR_UNAVAILABLE":
                raise
            error = e.code if isinstance(e, WorkerError) else "LAYOUT_FAILED"
            log.warning("job %s: page %d failed: %s %s", ctx.job["id"], number, error, type(e).__name__)
    if layout:
        ctx.check()
        if layout is not cached:
            ctx.storage.put_json(_key(run_id, number), layout | revision)
        items = layout["items"]
        _save_crops(ctx, path, run_id, number, _photos(layout))
        metrics = {
            "items": len(items),
            "stories": sum(i["kind"] == "STORY" for i in items),
            "excluded": sum(bool(i["excluded"]) for i in items),
            "unresolved": sum(not i["excluded"] and i["kind"] == "UNCERTAIN" for i in items),
        }
        if section := layout.get("section_header"):
            metrics["sectionHeader"] = section
        stats = json.dumps(metrics)

    with ctx.write() as con:
        if not _locked_run(con, run_id):
            return
        con.run('UPDATE "ImportPage" SET state = :state, error = :error, stats = COALESCE(CAST(:stats AS jsonb), stats), '
                '"updatedAt" = now() WHERE "runId" = :run AND "pageNumber" = :n',
                state="FAILED" if error else "DONE", error=error, stats=stats, run=run_id, n=number)
        if error == "CHECKSUM_MISMATCH":
            con.run('UPDATE "ImportRun" SET state = \'BLOCKED\', "updatedAt" = now() WHERE id = :run', run=run_id)
            ctx.complete(con)
            return
        # The run lock is held, so exactly one of two last pages sees none left.
        if not con.run(_UNFINISHED, run=run_id):
            con.run(_ENQUEUE, run=run_id)
        ctx.complete(con)


def _photos(layout: dict) -> set[tuple]:
    """The areas staff may want as pictures. NOTHING_READ stands for the whole page, not for a photo."""
    return {tuple(b["bbox"]) for i in layout["items"]
            if not i["excluded"] and not any(f["code"] in ("NOTHING_READ", "UNREAD_AREA") for f in i["flags"])
            for b in i["blocks"] if b["role"] == "IMAGE"}


def _save_crops(ctx, path: str, run_id: int, number: int, boxes: set[tuple]) -> None:
    """One JPEG for each box, under the key in docs/jobs.md. A photo that cannot be made is left out."""
    if not boxes:
        return
    from .geometry import page_geometry
    from .pdf import get_page, open_pdf
    from .render import render_region

    out = os.path.join(ctx.tmp, "crop.jpg")
    doc = open_pdf(path)
    page = get_page(doc, number)
    try:
        geo = page_geometry(page)
        for box in sorted(boxes):
            ctx.check()
            name = "-".join(str(round(v * 100_000)) for v in box)
            try:
                render_region(page, geo, box).save(out, quality=85)
                ctx.storage.upload_jpeg(f"derived/imports/{run_id}/images/{number}/{name}.jpg", out)
            except Exception as e:
                log.warning("job %s: page %d: a photo crop failed: %s", ctx.job["id"], number, type(e).__name__)
    finally:
        page.close()
        doc.close()


def read_layout(path: str, number: int, cache_dir: str | None, sha: str, repeated: set = frozenset(),
                config=None) -> dict:
    from .extract import Config, extract_page
    from .pdf import get_page, open_pdf

    result = extract_page(path, number, config=config or Config(), cache_dir=cache_dir, source_sha256=sha)
    doc = open_pdf(path)
    page = get_page(doc, number)
    try:
        graphics = read_graphics(page)
    finally:
        page.close()
        doc.close()
    return analyse_page(result, graphics, repeated)


def _source(ctx, file_id: int) -> tuple[str | None, str]:
    """The issue PDF, kept in the cache so that 32 page jobs download it once."""
    from .pdf import sha256_file

    row = one(ctx.con, '''SELECT "editionId", COALESCE("pdfSha256", sha256) AS sha256,
                         COALESCE("pdfSize", size) AS size FROM "EditionFile" WHERE id = :id
                         AND kind IN ('PDF', 'BUNDLE') AND state IN ('READY', 'REPLACED')
                         AND (validation IS NULL OR validation = 'VALIDATED')''', id=file_id)
    if not row:
        return None, ""
    directory = os.path.join(ctx.settings.cache_dir, "sources") if ctx.settings.cache_dir else ctx.tmp
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, f"file-{file_id}-{(row['sha256'] or '')[:16]}.pdf")
    if row["sha256"] and os.path.exists(path) and os.path.getsize(path) == row["size"]:
        return path, row["sha256"]
    with tempfile.NamedTemporaryFile(dir=directory, suffix=".part", delete=False) as handle:
        part = handle.name
    try:
        ctx.storage.download(f"editions/{row['editionId']}/files/{file_id}/source.pdf", part)
        sha = sha256_file(part)
        if os.path.getsize(part) != row["size"] or (row["sha256"] and sha != row["sha256"]):
            return None, sha
        os.replace(part, path)
        return path, sha
    finally:
        if os.path.exists(part):
            os.unlink(part)


# ------------------------------------------------------------------- the run

def _words(title: str | None) -> set[str]:
    clean = "".join(c if unicodedata.category(c)[0] in "LM" else " "
                    for c in unicodedata.normalize("NFC", title or "").lower())
    return {w for w in clean.split() if len(w) > 1}


def join_pages(layouts: list[dict], labels: dict[str, int] | None = None) -> list[dict]:
    """Assemble in PDF order, using confirmed print labels for page references."""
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
        printed = first.get("jump_to")
        target = labels.get(str(printed), printed) if labels else printed
        if not target or id(first) in joined or target == first["page"]:
            continue
        there = [i for i in live if i["page"] == target and i is not first and id(i) not in joined
                 and i["kind"] in ("STORY", "UNCERTAIN")]
        marked = [i for i in there if (labels or {}).get(str(i.get("jump_from")), i.get("jump_from")) == first["page"]]
        words = _words(first["title"])
        byline = _words(first["byline"])
        subject = words | _words(" ".join(b["text"][:350] for b in first["blocks"] if b["role"] == "BODY"))

        def rank(other):
            title = _words(other["title"])
            context = _words(" ".join(b["text"][:350] for b in other["blocks"] if b["role"] == "BODY"))
            return (bool(byline and byline == _words(other["byline"])), len(words & title), len(subject & context))

        pool = marked or [i for i in there if (words and 2 * rank(i)[1] >= len(words))
                          or (rank(i)[0] and rank(i)[2] >= 3)]
        if not pool:
            note(first, "CONTINUATION_UNMATCHED")
            continue
        rest = max(pool, key=rank)
        if len(marked) != 1 or (words and not words & _words(rest["title"])):
            note(first, "CONTINUATION_DOUBTFUL")
            first["confidence"] = min(first["confidence"], 0.5)
        if rest["kind"] != first["kind"]:
            first["kind"] = "UNCERTAIN"
        if byline and rest["byline"] and byline != _words(rest["byline"]):
            note(first, "CONTINUATION_BYLINE_DIFFERS")
        for pattern, code in ((r"\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b", "CONTINUATION_DATE_DIFFERS"),
                              (r"\d+", "CONTINUATION_NUMBER_DIFFERS")):
            a, b = (set(re.findall(pattern, (i["title"] or "").translate(DIGITS))) for i in (first, rest))
            if a and b and a != b:
                note(first, code)
        first["blocks"] = first["blocks"] + [b | {"role": "BODY" if b["role"] == "HEADLINE" else b["role"]}
                                             for b in rest["blocks"]]
        first["flags"] += rest["flags"]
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
    manual = ctx.job["payload"].get("manual", False)
    run = one(ctx.con, 'SELECT state, "editionFileId" FROM "ImportRun" WHERE id = :run', run=run_id)
    if run and run["state"] == "PAUSED":
        raise JobPaused
    if not run or run["state"] not in _OPEN or ctx.con.run(_UNFINISHED, run=run_id):
        return
    done = ctx.con.run('SELECT "pageNumber" FROM "ImportPage" WHERE "runId" = :run AND state = \'DONE\' '
                       'ORDER BY "pageNumber"', run=run_id)
    layouts = [ctx.storage.get_json(_key(run_id, n)) for (n,) in done]
    # Only here are all pages known: with a banner, the pages are laid out again without it.
    if not manual and (repeated := banners(layouts)):
        path, sha = _source(ctx, run["editionFileId"])
        if path:
            for index, (n,) in enumerate(done):
                before, layouts[index] = layouts[index], read_layout(path, n, ctx.settings.cache_dir, sha, repeated, ctx.extraction)
                _save_crops(ctx, path, run_id, n, _photos(layouts[index]) - _photos(before))
    labels = dict(ctx.con.run('''SELECT "printLabel", min("pageNumber") FROM "EditionPage"
                                WHERE "fileId" = :id AND "printLabel" IS NOT NULL
                                GROUP BY "printLabel" HAVING count(*) = 1''', id=run["editionFileId"]))
    labels = {label.translate(DIGITS): n for label, n in labels.items()}
    items = join_pages(layouts, labels)
    _add_evidence(ctx, run["editionFileId"], items, labels)
    _flag_possible_reprints(ctx, run["editionFileId"], items)
    ctx.check()

    with ctx.write() as con:
        if not _locked_run(con, run_id) or con.run(_UNFINISHED, run=run_id):
            return
        _write_candidates(con, run_id, items)
        failed = con.run('SELECT 1 FROM "ImportPage" WHERE "runId" = :run AND state = \'FAILED\' LIMIT 1', run=run_id)
        con.run('UPDATE "ImportRun" SET state = CAST(:state AS "ImportRunState"), "engineVersion" = :engine, '
                '"updatedAt" = now() WHERE id = :run',
                state="PARTIAL" if failed and not manual else "REVIEW_READY", engine=f"azt_worker/{__version__}", run=run_id)
        ctx.complete(con)
    log.info("job %s: run %d has %d candidates", ctx.job["id"], run_id, len(items))


def _add_evidence(ctx, file_id, items, labels):
    rows = ctx.con.run('''SELECT source.id, source.evidence FROM "EditionFile" source
                         JOIN "EditionFile" pdf ON pdf."editionId" = source."editionId"
                         WHERE pdf.id = :id AND source.validation = 'VALIDATED'
                         AND source.evidence IS NOT NULL AND (source.id = pdf.id OR source.kind = 'TEXT')
                         ORDER BY source.id DESC LIMIT 10''', id=file_id)
    for item in (i for i in items if i["kind"] == "STORY" and not i["excluded"]):
        title = _words(item["title"])
        if len(title) < 3:
            continue
        hints = []
        for source_id, evidence in rows:
            for row in evidence.get("manifest", []):
                if title == _words(row["headline"]) and any(
                    labels.get(label.translate(DIGITS), int(label) if label.isascii() and label.isdigit() else None)
                    == item["page"] for label in row["pageLabels"]
                ):
                    hints.append({"sourceId": source_id, **row})
            lines = evidence.get("text", "").splitlines()
            if any(_words(line) == title for line in lines):
                hints.append({"sourceId": source_id, "headline": item["title"]})
        if hints:
            item["blocks"][0]["provenance"]["supplementaryEvidence"] = hints[:10]


def _flag_possible_reprints(ctx, file_id, items):
    titled = [i for i in items if i["kind"] == "STORY" and len(_words(i["title"])) >= 4]
    if not titled:
        return
    titles = list({i["title"] for i in titled})
    matches = {title for (title,) in ctx.con.run('''
        SELECT DISTINCT c.title FROM "Candidate" c JOIN "ImportRun" r ON r.id = c."runId"
        JOIN "EditionFile" old ON old.id = r."editionFileId"
        JOIN "EditionFile" current_file ON current_file.id = :id
        WHERE old."editionId" <> current_file."editionId" AND c.title = ANY(:titles)
          AND c.kind = 'STORY' AND c.state IN ('VERIFIED', 'LINKED', 'DRAFT_CREATED')
    ''', id=file_id, titles=titles)}
    for item in titled:
        if item["title"] in matches:
            item["flags"].append({"code": "POSSIBLE_REPRINT", "page": item["page"]})


def _write_candidates(con, run_id: int, items: list[dict]) -> None:
    """Replace what nobody has worked on; never change or repeat what somebody has."""
    reviewed = '"touchedAt" IS NOT NULL OR state NOT IN (\'NEEDS_REVIEW\', \'EXCLUDED\')'
    held = set()
    for page, bbox, polygon in con.run(f'''SELECT b."pageNumber", b.bbox, b.provenance->'polygon'
        FROM "CandidateBlock" b JOIN "Candidate" c ON c.id = b."candidateId"
        WHERE c."runId" = :run AND ({reviewed})''', run=run_id):
        held.add(_held(bbox, page))
        if isinstance(polygon, list) and len(polygon) == 4:
            held.add(_held([*polygon[0], *polygon[2]], page))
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
            flags=json.dumps([flag(f["code"], f.get("page")) | ({"bbox": f["bbox"]} if "bbox" in f else {})
                              for f in flags], ensure_ascii=False), position=order)
        for position, b in enumerate(blocks, 1):
            con.run("""
                INSERT INTO "CandidateBlock"
                  ("candidateId", "pageNumber", bbox, role, text, transcript, source, confidence, "order", provenance)
                VALUES (:candidate, :page, CAST(:bbox AS jsonb), CAST(:role AS "BlockRole"), :text, :text,
                        CAST(:source AS "BlockSource"), :confidence, :position, CAST(:provenance AS jsonb))""",
                candidate=candidate["id"], page=b["page"], bbox=json.dumps(b["bbox"]), role=b["role"],
                text=b["text"].replace("\x00", ""), source=b["source"], confidence=b["confidence"],
                position=position, provenance=json.dumps(b.get("provenance"), ensure_ascii=False))


def proof_ocr(ctx):
    from contextlib import closing

    from .geometry import page_geometry
    from .ocr import recognise
    from .pdf import get_page, open_pdf
    from .render import render_region

    payload = ctx.job["payload"]
    path, _ = _source(ctx, payload["fileId"])
    if not path:
        raise WorkerError("FILE_NOT_FOUND", "proof source unavailable")
    box = payload["bbox"]
    if (not isinstance(box, list) or len(box) != 4
            or not all(isinstance(v, (float, int)) and 0 <= v <= 1 for v in box)
            or box[2] <= box[0] or box[3] <= box[1]):
        raise WorkerError("BAD_ARGUMENT", "invalid proof region")
    with open_pdf(path) as doc, closing(get_page(doc, payload["pageNumber"])) as page:
        with render_region(page, page_geometry(page), box, longest=2400) as image:
            result = recognise(image)
    with ctx.write() as con:
        con.run('UPDATE "Job" SET result = CAST(:result AS jsonb) WHERE id = :id', id=ctx.job["id"],
                result=json.dumps({"text": result.text.replace("\x00", "")[:20000],
                                   "confidence": max(0, min(1, result.conf / 100))}, ensure_ascii=False))
        ctx.complete(con)
