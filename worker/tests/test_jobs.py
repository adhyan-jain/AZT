"""The job loop and edition.prepare against the local Postgres and object storage.

Needs TEST_DATABASE_URL (any database on the server, with CREATE rights),
TEST_S3_ENDPOINT and the backend migrations; ./check.sh worker provides them.
A throwaway database is created for the run and dropped afterwards.
"""

import hashlib
import io
import os
import secrets
import signal
import socket
import subprocess
import sys
import threading
import time
from dataclasses import replace
from pathlib import Path

import pypdfium2 as pdfium
import pytest
from botocore.exceptions import ClientError
from PIL import Image, ImageChops, ImageStat
from reportlab.lib.utils import ImageReader

from azt_worker import __version__, config, imports, jobs, prepare
from azt_worker.db import connect, one, transaction
from azt_worker.storage import Storage

from fixtures import UNICODE_LINES, draw_lines, image_of, pdf, unicode_font, unicode_page

MIGRATIONS = Path(os.environ.get("MIGRATIONS_DIR", "/app/migrations"))
BUCKET = "azt-worker-test"


@pytest.fixture(scope="session")
def database():
    env = {
        "DATABASE_URL": os.environ["TEST_DATABASE_URL"], "S3_ENDPOINT": os.environ["TEST_S3_ENDPOINT"],
        "S3_BUCKET_NAME": BUCKET, "AWS_ACCESS_KEY_ID": "azt-local", "AWS_SECRET_ACCESS_KEY": "azt-local-secret",
    }
    admin_settings = config.load(env)
    name = f"azt_worker_test_{secrets.token_hex(4)}"
    admin = connect(admin_settings)
    admin.run(f'CREATE DATABASE "{name}"')
    settings = replace(admin_settings, db_name=name)
    try:
        con = connect(settings)
        files = sorted(MIGRATIONS.glob("*/migration.sql"))
        assert files, "no migrations mounted"
        for migration in files:
            con.run(migration.read_text(encoding="utf-8"))
        con.close()
        try:
            Storage(settings).client.create_bucket(Bucket=BUCKET)
        except ClientError as e:
            assert "BucketAlready" in e.response["Error"]["Code"]
        yield settings
    finally:
        admin.run(f'DROP DATABASE "{name}" WITH (FORCE)')
        admin.close()


@pytest.fixture
def db(database):
    con = connect(database)
    con.run('TRUNCATE "Job", "Edition" RESTART IDENTITY CASCADE')
    yield con
    con.close()


@pytest.fixture(scope="session")
def issue_pdf(tmp_path_factory):
    path = tmp_path_factory.mktemp("jobs") / "issue.pdf"
    return Path(pdf(path, unicode_page(), unicode_page(UNICODE_LINES[::-1]), unicode_page(UNICODE_LINES[:2])))


def upload(database, db, path, *, sha=None):
    """What the API does: a row in CHECKING, the object in storage and a job."""
    data = Path(path).read_bytes()
    edition = one(db, 'INSERT INTO "Edition" (title, slug) VALUES (:t, :t) RETURNING id', t=secrets.token_hex(6))["id"]
    file_id = one(db, """INSERT INTO "EditionFile" ("editionId", name, size, sha256, state)
        VALUES (:e, 'x.pdf', :size, :sha, 'CHECKING') RETURNING id""",
        e=edition, size=len(data), sha=sha or hashlib.sha256(data).hexdigest())["id"]
    # Ids restart with every test while the bucket stays, so always overwrite.
    Storage(database).client.put_object(Bucket=BUCKET, Key=f"editions/{edition}/files/{file_id}/source.pdf", Body=data)
    db.run("""INSERT INTO "Job" (type, "dedupeKey", payload)
        VALUES ('edition.prepare', :key, CAST(:payload AS jsonb))""",
        key=f"edition.prepare:{file_id}", payload=f'{{"fileId": {file_id}}}')
    return edition, file_id


def run_next(settings, db, worker="py-test"):
    job = jobs.claim(db, ["edition.prepare"], worker)
    assert job, "nothing to claim"
    assert jobs.run_job(settings, job, worker, every=0.2)
    return job


def file_row(db, file_id):
    return one(db, 'SELECT state, "pageCount", issues, "checkedAt" FROM "EditionFile" WHERE id = :id', id=file_id)


def pages(db, file_id):
    return db.run('SELECT "pageNumber", state, "textContent", "textQuality", "widthPt", "heightPt", rotation '
                  'FROM "EditionPage" WHERE "fileId" = :id ORDER BY "pageNumber"', id=file_id)


def job_row(db):
    return one(db, 'SELECT status, attempts, "leasedBy", "lastError", "finishedAt", '
                   '''extract(epoch FROM "runAfter" - now()) AS wait FROM "Job" WHERE type = 'edition.prepare' ''')


def stored(database, key):
    try:
        return Storage(database).client.head_object(Bucket=BUCKET, Key=key)
    except ClientError:
        return None


def steal(database):
    other = connect(database)
    other.run("""UPDATE "Job" SET "leasedBy" = 'someone-else'""")
    other.close()


@pytest.fixture
def serial_text(db):
    db.run('INSERT INTO "OperationsSettings" (id, "ocrWorkers") VALUES (1, 1) '
           'ON CONFLICT (id) DO UPDATE SET "ocrWorkers" = 1')
    yield
    db.run('UPDATE "OperationsSettings" SET "ocrWorkers" = 2 WHERE id = 1')


def test_success_previews_come_before_text(database, db, issue_pdf, monkeypatch, serial_text):
    edition, file_id = upload(database, db, issue_pdf)
    seen = []
    real = prepare.extract_page

    def spy(*args, **kwargs):
        if not seen:  # the first text read: every preview must already be served
            other = connect(database)
            seen.append((file_row(other, file_id), pages(other, file_id)))
            other.close()
        return real(*args, **kwargs)

    monkeypatch.setattr(prepare, "extract_page", spy)
    run_next(database, db)

    early_file, early_pages = seen[0]
    assert early_file["state"] == "CHECKING" and early_file["pageCount"] == 3
    assert [(p[1], p[3]) for p in early_pages] == [("READY", None)] * 3

    result = file_row(db, file_id)
    assert result["state"] == "READY" and result["checkedAt"] and result["pageCount"] == 3
    assert [i["severity"] for i in result["issues"]] == ["warning"] * len(result["issues"])
    rows = pages(db, file_id)
    assert [p[0] for p in rows] == [1, 2, 3]
    assert [(p[1], p[3], p[4], p[5]) for p in rows] == [("READY", "TEXT", 400, 600)] * 3
    assert UNICODE_LINES[0] in rows[0][2]
    for n in (1, 2, 3):
        for kind in ("preview", "thumb"):
            head = stored(database, f"editions/{edition}/files/{file_id}/pages/{n}/{kind}.jpg")
            assert head and head["ContentType"] == "image/jpeg"
    assert job_row(db)["status"] == "SUCCEEDED"


@pytest.mark.parametrize("content, code", [
    (b"%PDF-1.7\n" + b"garbage" * 200, "CORRUPT"),
    (b"this is a picture, not a PDF", "NOT_A_PDF"),
])
def test_bad_file_is_rejected_and_the_job_succeeds(database, db, tmp_path, content, code):
    path = tmp_path / "bad.pdf"
    path.write_bytes(content)
    _, file_id = upload(database, db, path)
    run_next(database, db)
    result = file_row(db, file_id)
    assert result["state"] == "REJECTED"
    [found] = result["issues"]
    assert found["code"] == code and found["severity"] == "error" and found["page"] is None
    assert found["message"] and any("\u0900" <= c <= "\u097f" for c in found["messageHi"])
    assert job_row(db)["status"] == "SUCCEEDED" and pages(db, file_id) == []


def test_changed_bytes_are_rejected(database, db, issue_pdf):
    _, file_id = upload(database, db, issue_pdf, sha="0" * 64)
    run_next(database, db)
    assert [i["code"] for i in file_row(db, file_id)["issues"]] == ["CHECKSUM_MISMATCH"]
    assert file_row(db, file_id)["state"] == "REJECTED"


def test_one_bad_page_leaves_the_rest_ready(database, db, issue_pdf, monkeypatch, serial_text):
    real_render, real_extract = prepare.render_pages, prepare.extract_page

    def render(path, out, numbers):
        if numbers == [2]:
            raise ValueError("broken page")
        return real_render(path, out, numbers)

    def extract(path, n, **kwargs):
        if n == 3:
            raise ValueError("broken text")
        return real_extract(path, n, **kwargs)

    monkeypatch.setattr(prepare, "render_pages", render)
    monkeypatch.setattr(prepare, "extract_page", extract)
    _, file_id = upload(database, db, issue_pdf)
    run_next(database, db)
    result = file_row(db, file_id)
    assert result["state"] == "READY"
    assert [(i["code"], i["page"]) for i in result["issues"]] == [
        ("NO_TRIM_BOX", 1), ("NO_TRIM_BOX", 2), ("NO_TRIM_BOX", 3),
        ("PAGE_NOT_RENDERED", 2), ("TEXT_NOT_READ", 3),
        ("MISSING_PAGE_LABEL", 1), ("MISSING_PAGE_LABEL", 2), ("MISSING_PAGE_LABEL", 3),
    ]
    assert [(p[1], p[3]) for p in pages(db, file_id)] == [("READY", "TEXT"), ("FAILED", None), ("READY", "NONE")]


def test_image_only_page_is_read_by_ocr(database, db, issue_pdf, tmp_path):
    picture = tmp_path / "scan.png"
    image = image_of(str(issue_pdf))
    image.save(picture)
    scan = pdf(tmp_path / "scan.pdf", lambda c: c.drawImage(str(picture), 0, 0, 400, 600))
    _, file_id = upload(database, db, scan)
    run_next(database, db)
    [page] = pages(db, file_id)
    assert page[3] == "OCR" and page[2]


def test_storage_failure_retries_then_dies(database, db, issue_pdf):
    _, file_id = upload(database, db, issue_pdf)
    broken = replace(database, s3_endpoint="http://127.0.0.1:1")
    waits = []
    for attempt in range(1, 6):
        run_next(broken, db)
        job = job_row(db)
        assert job["attempts"] == attempt and job["leasedBy"] is None
        assert job["lastError"] == "EndpointConnectionError"
        waits.append(round(float(job["wait"]) / 30))
        assert job["status"] == ("DEAD" if attempt == 5 else "QUEUED")
        assert jobs.claim(db, ["edition.prepare"], "py-test") is None  # backing off, or dead
        db.run('UPDATE "Job" SET "runAfter" = now()')
    assert waits == [2, 4, 8, 16, 32] and job["finishedAt"]
    # The worker leaves the file alone; the Node runner rejects it.
    assert file_row(db, file_id)["state"] == "CHECKING"


@pytest.mark.parametrize("stage", ["download", "text"])
def test_lost_lease_writes_nothing_more(database, db, issue_pdf, monkeypatch, stage, serial_text):
    _, file_id = upload(database, db, issue_pdf)
    if stage == "download":
        real = Storage.download

        def download(self, key, path):
            real(self, key, path)
            steal(database)

        monkeypatch.setattr(Storage, "download", download)
    else:
        real_extract = prepare.extract_page

        def extract(*args, **kwargs):
            steal(database)
            return real_extract(*args, **kwargs)

        monkeypatch.setattr(prepare, "extract_page", extract)
    run_next(database, db)
    job = job_row(db)
    assert (job["status"], job["leasedBy"], job["lastError"]) == ("RUNNING", "someone-else", None)
    result = file_row(db, file_id)
    assert result["state"] == "CHECKING" and result["issues"] == [] and result["checkedAt"] is None
    if stage == "download":
        assert result["pageCount"] is None and pages(db, file_id) == []
    else:  # the previews were written while the lease was still ours, the text was not
        assert [p[2] for p in pages(db, file_id)] == [None] * 3


def test_heartbeat_extends_the_lease_and_notices_its_loss(database, db, issue_pdf):
    upload(database, db, issue_pdf)
    job = jobs.claim(db, ["edition.prepare"], "py-a")
    db.run("""UPDATE "Job" SET "leaseUntil" = now() + interval '1 second'""")
    assert jobs.heartbeat(db, job["id"], "py-a")
    assert one(db, 'SELECT "leaseUntil" > now() + interval \'100 seconds\' AS ok FROM "Job"')["ok"]
    assert not jobs.heartbeat(db, job["id"], "py-b")


def test_cancelled_file_stops_the_job(database, db, issue_pdf, monkeypatch, serial_text):
    _, file_id = upload(database, db, issue_pdf)
    real = prepare.extract_page

    def extract(*args, **kwargs):
        other = connect(database)
        other.run("""UPDATE "EditionFile" SET state = 'CANCELLED'""")
        other.close()
        return real(*args, **kwargs)

    monkeypatch.setattr(prepare, "extract_page", extract)
    run_next(database, db)
    assert job_row(db)["status"] == "SUCCEEDED"
    assert [p[2] for p in pages(db, file_id)] == [None] * 3


def test_rerun_is_idempotent(database, db, issue_pdf):
    _, file_id = upload(database, db, issue_pdf)
    run_next(database, db)
    first = pages(db, file_id), file_row(db, file_id)["issues"]
    assert [row[3] for row in first[0]] == ["TEXT", "TEXT", "TEXT"]
    requeue = """UPDATE "Job" SET status = 'QUEUED', attempts = 0, "runAfter" = now(), "finishedAt" = NULL WHERE type = 'edition.prepare'"""
    db.run(requeue)
    db.run("""UPDATE "EditionFile" SET state = 'CHECKING', issues = '[]', "checkedAt" = NULL""")
    run_next(database, db)
    assert (pages(db, file_id), file_row(db, file_id)["issues"]) == first
    # A duplicate delivery for a finished file changes nothing.
    checked = file_row(db, file_id)["checkedAt"]
    db.run(requeue)
    run_next(database, db)
    assert file_row(db, file_id)["checkedAt"] == checked and job_row(db)["status"] == "SUCCEEDED"
    assert one(db, 'SELECT count(*) FROM "ImportRun" WHERE "editionFileId" = :id', id=file_id)["count"] == 1
    assert one(db, """SELECT count(*) FROM "Job" WHERE type = 'import.page'""")["count"] == 3


def test_two_workers_never_take_the_same_job(database, db):
    db.run("""INSERT INTO "Job" (type, "dedupeKey") SELECT 'edition.prepare', 'k' || n FROM generate_series(1, 60) n""")
    db.run("""INSERT INTO "Job" (type, "dedupeKey") VALUES ('article.release', 'other')""")
    # While one claim is still open, another must skip that row, not wait for it.
    first, second = connect(database), connect(database)
    with transaction(first):
        a = jobs.claim(first, ["edition.prepare"], "py-1")
        b = jobs.claim(second, ["edition.prepare"], "py-2")
    assert a["id"] != b["id"]
    first.close()
    second.close()

    taken: list[int] = [a["id"], b["id"]]

    def drain(name):
        con = connect(database)
        while job := jobs.claim(con, ["edition.prepare"], name):
            taken.append(job["id"])
        con.close()

    threads = [threading.Thread(target=drain, args=(f"py-{i}",)) for i in range(6)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(taken) == len(set(taken)) == 60
    # Other services' job types are never touched.
    assert one(db, """SELECT status FROM "Job" WHERE type = 'article.release'""")["status"] == "QUEUED"


def test_expired_lease_is_reclaimed_or_reaped(database, db):
    db.run("""INSERT INTO "Job" (type, "dedupeKey", status, attempts, "leasedBy", "leaseUntil")
        VALUES ('edition.prepare', 'again', 'RUNNING', 1, 'dead', now() - interval '1 second'),
               ('edition.prepare', 'spent', 'RUNNING', 5, 'dead', now() - interval '1 second')""")
    jobs.reap(db)
    assert jobs.claim(db, ["edition.prepare"], "py-b")["dedupeKey"] == "again"
    spent = one(db, """SELECT status, "lastError" FROM "Job" WHERE "dedupeKey" = 'spent'""")
    assert spent == {"status": "DEAD", "lastError": "lease expired"}


def test_sigterm_hands_the_job_back(database, db, issue_pdf):
    upload(database, db, issue_pdf)
    with socket.socket() as silent:  # storage that accepts and never answers
        silent.bind(("127.0.0.1", 0))
        silent.listen()
        env = {
            **os.environ,
            "DATABASE_URL": f"postgresql://{database.db_user}:{database.db_password}"
                            f"@{database.db_host}:{database.db_port}/{database.db_name}",
            "S3_ENDPOINT": f"http://127.0.0.1:{silent.getsockname()[1]}", "S3_BUCKET_NAME": BUCKET,
            "AWS_ACCESS_KEY_ID": "azt-local", "AWS_SECRET_ACCESS_KEY": "azt-local-secret",
        }
        process = subprocess.Popen([sys.executable, "-m", "azt_worker", "work"], env=env,
                                   stdout=subprocess.PIPE, text=True)
        try:
            deadline = time.monotonic() + 20
            while job_row(db)["status"] != "RUNNING" and time.monotonic() < deadline:
                time.sleep(0.1)
            time.sleep(1)
            process.send_signal(signal.SIGTERM)
            out, _ = process.communicate(timeout=8)
        finally:
            process.kill()
    assert process.returncode == 0 and "released for shutdown" in out
    job = job_row(db)
    assert (job["status"], job["attempts"], job["leasedBy"]) == ("QUEUED", 0, None)


@pytest.mark.parametrize("name, value", [
    ("DATABASE_URL", "postgresql://u:secretpw@db.example.com/x"),
    ("DATABASE_URL", "postgresql://u:secretpw@localhost/x?host=db.example.com"),
    ("S3_ENDPOINT", "https://s3.amazonaws.com"),
    ("S3_ENDPOINT", ""),
])
def test_guard_refuses_other_hosts(name, value):
    env = {
        "DATABASE_URL": "postgresql://u:p@127.0.0.1:55432/x", "S3_ENDPOINT": "http://storage:7070",
        "S3_BUCKET_NAME": "b", "AWS_ACCESS_KEY_ID": "k", "AWS_SECRET_ACCESS_KEY": "s", name: value,
    }
    with pytest.raises(config.ConfigError) as error:
        config.load(env)
    assert "secretpw" not in str(error.value) and "example.com" not in str(error.value)


# ------------------------------------------------------- import.page / assemble

IMPORT_TYPES = ["import.page", "import.assemble"]


def new_import(database, db, path, pages=3):
    """What the API does: an uploaded file, a run, its pages and one job each."""
    edition, file_id = upload(database, db, path)
    db.run('''UPDATE "EditionFile" SET state = 'READY', validation = 'VALIDATED', "pageCount" = :pages
              WHERE id = :id''', id=file_id, pages=pages)
    db.run('TRUNCATE "Job"')
    run_id = one(db, 'INSERT INTO "ImportRun" ("editionFileId", "updatedAt") VALUES (:f, now()) RETURNING id',
                 f=file_id)["id"]
    for n in range(1, pages + 1):
        db.run('INSERT INTO "ImportPage" ("runId", "pageNumber") VALUES (:r, :n)', r=run_id, n=n)
        db.run("""INSERT INTO "Job" (type, "dedupeKey", payload) VALUES ('import.page', :k,
            jsonb_build_object('runId', CAST(:r AS int), 'pageNumber', CAST(:n AS int)))""",
               k=f"import.page:{run_id}:{n}", r=run_id, n=n)
    return run_id


def drain(settings, db, types=IMPORT_TYPES):
    while job := jobs.claim(db, types, "py-test"):
        assert jobs.run_job(settings, job, "py-test", every=0.2)


def test_quark_waits_and_uses_the_same_import_after_export(database, db, issue_pdf):
    edition, archive = upload(database, db, issue_pdf)
    source = b"\0\0IIXPR3" + b"synthetic archive"
    db.run('''UPDATE "EditionFile" SET kind = 'QUARK', name = 'paper.qxp', validation = 'QUARANTINED',
               size = :size, sha256 = :sha, "createdById" = 1 WHERE id = :id''',
           id=archive, size=len(source), sha=hashlib.sha256(source).hexdigest())
    storage = Storage(database)
    storage.client.put_object(Bucket=BUCKET, Key=f"editions/{edition}/files/{archive}/source.quark", Body=source)
    run_next(database, db)
    waiting = one(db, 'SELECT id, state FROM "ImportRun" WHERE "editionFileId" = :id', id=archive)
    assert waiting["state"] == file_row(db, archive)["state"] == "NEEDS_EXPORT"
    assert pages(db, archive) == []

    content = issue_pdf.read_bytes()
    exported = one(db, '''INSERT INTO "EditionFile" ("editionId", name, size, sha256, state,
                       validation, "exportForId", "createdById") VALUES
                       (:edition, 'export.pdf', :size, :sha, 'CHECKING', 'QUARANTINED', :archive, 1) RETURNING id''',
                   edition=edition, size=len(content), sha=hashlib.sha256(content).hexdigest(), archive=archive)["id"]
    storage.client.put_object(Bucket=BUCKET, Key=f"editions/{edition}/files/{exported}/source.pdf", Body=content)
    db.run('''UPDATE "ImportRun" SET state = 'PREFLIGHT' WHERE id = :id''', id=waiting["id"])
    db.run('''INSERT INTO "Job" (type, "dedupeKey", payload)
              VALUES ('edition.prepare', :key, jsonb_build_object('fileId', CAST(:id AS int)))''',
           key=f"edition.prepare:{exported}", id=exported)
    run_next(database, db)
    assert file_row(db, archive)["state"] == "ARCHIVED"
    assert file_row(db, exported)["state"] == "READY"
    assert one(db, 'SELECT id, state FROM "ImportRun" WHERE "editionFileId" = :id', id=exported) == {
        "id": waiting["id"], "state": "QUEUED",
    }
    assert len(page_states(db, waiting["id"])) == 3
    assert stored(database, f"editions/{edition}/files/{exported}/public.pdf")


def test_pdf_with_the_wrong_page_count_stays_unavailable(database, db, issue_pdf):
    edition, file_id = upload(database, db, issue_pdf)
    db.run('UPDATE "Edition" SET "expectedPages" = 4 WHERE id = :id', id=edition)
    run_next(database, db)
    result = file_row(db, file_id)
    assert result["state"] == "REJECTED"
    assert [problem["code"] for problem in result["issues"]] == ["PAGE_COUNT_DIFFERS"]
    assert "4" in result["issues"][0]["messageHi"] and "3" in result["issues"][0]["messageHi"]
    assert pages(db, file_id) == []


def test_crashed_import_resumes_without_reprocessing_completed_pages(database, db, issue_pdf, monkeypatch, tmp_path):
    run_id = new_import(database, db, issue_pdf)
    first = jobs.claim(db, ["import.page"], "py-first")
    assert first["payload"]["pageNumber"] == 1
    assert jobs.run_job(database, first, "py-first")
    env = {
        **os.environ, "TMPDIR": str(tmp_path),
        "DATABASE_URL": f"postgresql://{database.db_user}:{database.db_password}"
                        f"@{database.db_host}:{database.db_port}/{database.db_name}",
        "S3_ENDPOINT": database.s3_endpoint, "S3_BUCKET_NAME": BUCKET,
        "AWS_ACCESS_KEY_ID": database.access_key, "AWS_SECRET_ACCESS_KEY": database.secret_key,
    }
    child = subprocess.run([sys.executable, "-c", """
import os
import signal
from azt_worker import config, imports, jobs

def crash(path, number, *args):
    assert number == 2
    os.kill(os.getpid(), signal.SIGKILL)

imports.read_layout = crash
jobs.work(config.load(), lambda: False)
"""], env=env, timeout=30, capture_output=True)
    assert child.returncode == -signal.SIGKILL
    second = one(db, 'SELECT id, status FROM "Job" WHERE "dedupeKey" = :key', key=f"import.page:{run_id}:2")
    assert second["status"] == "RUNNING"
    db.run('''UPDATE "Job" SET "leaseUntil" = now() - interval '1 second' WHERE id = :id''', id=second["id"])
    seen = []
    read_layout = imports.read_layout

    def read(path, n, *args, **kwargs):
        seen.append(n)
        return read_layout(path, n, *args, **kwargs)

    monkeypatch.setattr(imports, "read_layout", read)
    drain(database, db, ["import.page"])
    assert seen == [2, 3]
    assert page_states(db, run_id) == [("DONE", None)] * 3
    drain(database, db, ["import.assemble"])
    assert run_row(db, run_id)["state"] == "REVIEW_READY"


def run_row(db, run_id):
    return one(db, 'SELECT state, "engineVersion" FROM "ImportRun" WHERE id = :r', r=run_id)


def page_states(db, run_id):
    return [tuple(r) for r in db.run('SELECT state, error FROM "ImportPage" WHERE "runId" = :r ORDER BY "pageNumber"',
                                     r=run_id)]


def candidates(db, run_id):
    rows = db.run('SELECT id, state, kind, title, flags, "touchedAt" FROM "Candidate" WHERE "runId" = :r '
                  'ORDER BY "order", id', r=run_id)
    return [dict(zip(("id", "state", "kind", "title", "flags", "touched"), r)) for r in rows]


def block_texts(db, run_id):
    rows = db.run('SELECT b.text FROM "CandidateBlock" b JOIN "Candidate" c ON c.id = b."candidateId" '
                  'WHERE c."runId" = :r', r=run_id)
    return "\n".join(r[0] for r in rows)


def assemble_jobs(db):
    return db.run("""SELECT status, attempts FROM "Job" WHERE type = 'import.assemble'""")


def test_import_reads_every_page_and_assembles_once(database, db, issue_pdf):
    run_id = new_import(database, db, issue_pdf)
    drain(database, db, ["import.page"])
    assert run_row(db, run_id)["state"] == "RUNNING"
    assert page_states(db, run_id) == [("DONE", None)] * 3
    assert assemble_jobs(db) == [["QUEUED", 0]]
    drain(database, db)
    assert run_row(db, run_id) == {"state": "REVIEW_READY", "engineVersion": f"azt_worker/{__version__}"}
    found = candidates(db, run_id)
    assert found and all(c["state"] in ("NEEDS_REVIEW", "EXCLUDED") for c in found)
    for line in UNICODE_LINES:
        assert line in block_texts(db, run_id)
    stats = one(db, 'SELECT stats FROM "ImportPage" WHERE "pageNumber" = 1')["stats"]
    assert set(stats) == {"items", "stories", "excluded", "unresolved"}


def test_two_last_pages_enqueue_assembly_exactly_once(database, db, issue_pdf):
    run_id = new_import(database, db, issue_pdf, pages=2)
    claimed = [jobs.claim(db, ["import.page"], f"py-{i}") for i in range(2)]
    threads = [threading.Thread(target=jobs.run_job, args=(database, job, f"py-{i}"), kwargs={"every": 5})
               for i, job in enumerate(claimed)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert page_states(db, run_id) == [("DONE", None)] * 2
    assert assemble_jobs(db) == [["QUEUED", 0]]


def test_a_failed_page_gives_a_partial_run_and_a_retry_completes_it(database, db, issue_pdf, monkeypatch):
    real = imports.read_layout

    def broken(path, number, *args):
        if number == 2:
            raise ValueError("unreadable")
        return real(path, number, *args)

    monkeypatch.setattr(imports, "read_layout", broken)
    run_id = new_import(database, db, issue_pdf)
    drain(database, db)
    assert page_states(db, run_id) == [("DONE", None), ("FAILED", "LAYOUT_FAILED"), ("DONE", None)]
    assert run_row(db, run_id)["state"] == "PARTIAL"
    before = candidates(db, run_id)
    assert before

    # A person works on one candidate, then the backend retries the failed page.
    db.run('UPDATE "Candidate" SET "touchedAt" = now(), title = \'edited\' WHERE id = :id', id=before[0]["id"])
    monkeypatch.setattr(imports, "read_layout", real)
    db.run('UPDATE "ImportRun" SET state = \'QUEUED\'')
    db.run('UPDATE "ImportPage" SET state = \'PENDING\', error = NULL WHERE "pageNumber" = 2')
    db.run("""UPDATE "Job" SET status = 'QUEUED', attempts = 0, "runAfter" = now(), "finishedAt" = NULL
              WHERE "dedupeKey" = :k""", k=f"import.page:{run_id}:2")
    drain(database, db)

    after = candidates(db, run_id)
    assert run_row(db, run_id)["state"] == "REVIEW_READY"
    assert [c for c in after if c["id"] == before[0]["id"]][0]["title"] == "edited"
    assert len(after) == 3, "the edited candidate is not repeated"
    for line in UNICODE_LINES[:2]:
        assert line in block_texts(db, run_id)


def test_a_cancelled_run_is_left_alone(database, db, issue_pdf):
    run_id = new_import(database, db, issue_pdf)
    db.run('UPDATE "ImportRun" SET state = \'CANCELLED\'')
    drain(database, db)
    assert page_states(db, run_id) == [("PENDING", None)] * 3
    assert candidates(db, run_id) == [] and assemble_jobs(db) == []
    assert {r[0] for r in db.run('SELECT status FROM "Job"')} == {"SUCCEEDED"}


def test_import_with_a_lost_lease_writes_nothing(database, db, issue_pdf, monkeypatch):
    real = imports.read_layout

    def stolen(*args):
        steal(database)
        return real(*args)

    monkeypatch.setattr(imports, "read_layout", stolen)
    run_id = new_import(database, db, issue_pdf, pages=1)
    drain(database, db, ["import.page"])
    assert page_states(db, run_id) == [("RUNNING", None)] and assemble_jobs(db) == []


def test_assembly_leaves_a_repeated_banner_out_of_the_stories(database, db, tmp_path):
    banner = "नगर में सफाई पर जोर, पानी की नई लाइन"

    def page(title):
        def draw(c):
            draw_lines(c, [banner], unicode_font(), x=20, y=520, size=20)
            draw_lines(c, [title], unicode_font(), x=20, y=470, size=18)
            long = [" ".join(UNICODE_LINES[:2])] * 8  # long enough to set the body size
            draw_lines(c, long, unicode_font(), x=20, y=440, size=10, leading=14)
        return draw

    run_id = new_import(database, db, pdf(tmp_path / "b.pdf", *map(page, UNICODE_LINES[:3])))
    drain(database, db)
    found = candidates(db, run_id)
    assert [c["state"] for c in found if c["flags"] and c["flags"][0]["code"] == "BANNER"] == ["EXCLUDED"] * 3
    assert [c["title"] for c in found if c["title"]] == UNICODE_LINES[:3]



# ------------------------------------------------------------------ photo crops

def quadrants(width=200, height=120):
    """A picture whose corners differ, so a turned or misplaced crop shows."""
    img = Image.new("RGB", (width, height))
    for x, y, colour in ((0, 0, "red"), (1, 0, "lime"), (0, 1, "blue"), (1, 1, "yellow")):
        img.paste(colour, (x * width // 2, y * height // 2, (x + 1) * width // 2, (y + 1) * height // 2))
    return ImageReader(img)


def crop_keys(database):
    client = Storage(database).client
    return sorted(o["Key"] for o in client.list_objects_v2(Bucket=BUCKET, Prefix="derived/imports/").get("Contents", [])
                  if "/images/" in o["Key"])


@pytest.fixture
def no_crops(database):
    for key in crop_keys(database):  # run ids restart with every test
        Storage(database).client.delete_object(Bucket=BUCKET, Key=key)


def image_blocks(db, run_id):
    rows = db.run('SELECT b.bbox FROM "CandidateBlock" b JOIN "Candidate" c ON c.id = b."candidateId" '
                  'WHERE c."runId" = :r AND b.role = \'IMAGE\' ORDER BY b.bbox::text', r=run_id)
    return [r[0] for r in rows]


def expected_key(run_id, bbox):
    return f"derived/imports/{run_id}/images/1/" + "-".join(str(round(v * 100_000)) for v in bbox) + ".jpg"


def stored_image(database, key):
    body = Storage(database).client.get_object(Bucket=BUCKET, Key=key)["Body"].read()
    return Image.open(io.BytesIO(body)).convert("RGB")


@pytest.mark.parametrize("rotation, options", [
    (0, {}), (90, {}), (180, {}), (270, {}), (0, {"cropBox": (30, 40, 380, 560)}), (90, {"cropBox": (30, 40, 560, 380)}),
    (90, {"cropBox": (30, 40, 380, 560)}),  # reaches past the media box
])
def test_a_photo_is_cropped_from_the_page(database, db, no_crops, tmp_path, rotation, options):
    def draw(c):
        c.setPageRotation(rotation)
        c.drawImage(quadrants(), 90, 200, 200, 120)

    path = pdf(tmp_path / "photo.pdf", draw, **options)
    run_id = new_import(database, db, path, pages=1)
    drain(database, db)
    [bbox] = image_blocks(db, run_id)
    assert crop_keys(database) == [expected_key(run_id, bbox)]

    crop = stored_image(database, expected_key(run_id, bbox))
    assert 700 < max(crop.size) <= 1600
    # The same area cut from the whole page, rendered without any cropping of our own.
    page = pdfium.PdfDocument(path)[0].render(scale=4).to_pil().convert("RGB")
    wanted = page.crop(tuple(round(v * s) for v, s in zip(bbox, page.size * 2)))
    diff = ImageChops.difference(crop.resize((40, 40)), wanted.resize((40, 40)))
    assert max(ImageStat.Stat(diff).mean) < 12


def test_a_failed_crop_does_not_fail_the_page(database, db, no_crops, tmp_path, monkeypatch, caplog):
    def draw(c):
        c.drawImage(quadrants(), 90, 80, 200, 120)
        c.drawImage(quadrants(), 90, 340, 200, 120)

    real, calls = Storage.upload_jpeg, []

    def first_one_fails(self, key, path):
        calls.append(key)
        if len(calls) == 1:
            raise OSError("no")
        real(self, key, path)

    monkeypatch.setattr(Storage, "upload_jpeg", first_one_fails)
    run_id = new_import(database, db, pdf(tmp_path / "two.pdf", draw), pages=1)
    drain(database, db)
    assert page_states(db, run_id) == [("DONE", None)]
    assert len(calls) == 2 and crop_keys(database) == calls[1:]
    assert "a photo crop failed" in caplog.text


def test_the_whole_page_stand_in_is_not_cropped(database, db, no_crops, tmp_path):
    run_id = new_import(database, db, pdf(tmp_path / "drawn.pdf", lambda c: c.rect(50, 200, 300, 200, fill=1)), pages=1)
    drain(database, db)
    flags = [f for c in candidates(db, run_id) for f in c["flags"]]
    assert [f["code"] for f in flags] == ["NOTHING_READ", "UNREAD_AREA"]
    assert len(flags[1]["bbox"]) == 4
    assert image_blocks(db, run_id) and crop_keys(database) == []


def test_a_photo_that_appears_when_the_banner_is_removed_is_cropped_too(database, db, no_crops, tmp_path, monkeypatch):
    run_id = new_import(database, db, pdf(tmp_path / "late.pdf", lambda c: c.drawImage(quadrants(), 90, 200, 200, 120)),
                        pages=1)
    drain(database, db, ["import.page"])
    [first] = crop_keys(database)
    real = imports.read_layout

    def with_another_photo(*args, **kwargs):
        layout = real(*args, **kwargs)
        item = layout["items"][0]
        layout["items"].append(item | {"blocks": [item["blocks"][0] | {"bbox": [0.1, 0.1, 0.3, 0.2]}]})
        return layout

    monkeypatch.setattr(imports, "banners", lambda layouts: {"x"})
    monkeypatch.setattr(imports, "read_layout", with_another_photo)
    drain(database, db)
    assert crop_keys(database) == sorted([first, expected_key(run_id, [0.1, 0.1, 0.3, 0.2])])


def test_auto_divide_off_reads_pages_but_starts_no_import(database, db, issue_pdf):
    _, file_id = upload(database, db, issue_pdf)
    db.run('''UPDATE "EditionFile" SET "intakeMetadata" = '{"autoDivide": false}' WHERE id = :id''', id=file_id)
    run_next(database, db)
    assert file_row(db, file_id)["state"] == "READY"
    assert db.run('SELECT id FROM "ImportRun"') == []
