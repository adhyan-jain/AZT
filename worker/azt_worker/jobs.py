"""The job queue and the `work` loop. The SQL and rules are those of docs/jobs.md."""

import logging
import os
import secrets
import shutil
import socket
import tempfile
import threading
import time
from contextlib import contextmanager

from . import imports, maintenance, prepare
from .config import Settings
from .db import close, connect, one, transaction
from .errors import JobPaused, WorkerError
from .extract import Config
from .storage import Storage

HANDLERS = {
    "edition.prepare": prepare.handle,
    "import.page": imports.import_page,
    "import.assemble": imports.assemble,
    "proof.ocr": imports.proof_ocr,
    "operations.cache.prune": maintenance.prune,
}
HEARTBEAT_SECONDS = 30.0
POLL_SECONDS = 2.0

log = logging.getLogger("azt_worker")

_HELD = 'WHERE id = :id AND "leasedBy" = :worker AND status = \'RUNNING\''


class LeaseLost(Exception):
    pass


def reap(con) -> None:
    con.run("""
        UPDATE "Job" SET status = 'DEAD', "leasedBy" = NULL, "leaseUntil" = NULL,
          "lastError" = COALESCE("lastError", 'lease expired'), "finishedAt" = now(), "updatedAt" = now()
        WHERE status = 'RUNNING' AND "leaseUntil" < now() AND attempts >= "maxAttempts" """)


def claim(con, types: list[str], worker: str) -> dict | None:
    return one(con, """
        WITH next AS (
          SELECT id FROM "Job"
          WHERE type = ANY(:kinds) AND attempts < "maxAttempts"
            AND NOT EXISTS (SELECT 1 FROM "ImportRun" r WHERE r.state = 'PAUSED'
              AND r.id::text = "Job".payload->>'runId' AND "Job".type IN ('import.page', 'import.assemble'))
            AND ((status = 'QUEUED' AND "runAfter" <= now())
              OR (status = 'RUNNING' AND "leaseUntil" < now()))
          ORDER BY "runAfter", id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        UPDATE "Job" SET status = 'RUNNING', attempts = attempts + 1, "leasedBy" = :worker,
          "leaseUntil" = now() + interval '120 seconds', "heartbeatAt" = now(), "updatedAt" = now()
        FROM next WHERE "Job".id = next.id
        RETURNING "Job".*""", kinds=types, worker=worker)


def heartbeat(con, job_id: int, worker: str) -> bool:
    """False means the lease was lost."""
    con.run(f"""UPDATE "Job" SET "leaseUntil" = now() + interval '120 seconds',
        "heartbeatAt" = now(), "updatedAt" = now() {_HELD}""", id=job_id, worker=worker)
    return con.row_count == 1


def complete(con, job_id: int, worker: str) -> None:
    con.run(f"""UPDATE "Job" SET status = 'SUCCEEDED', "leaseUntil" = NULL,
        "finishedAt" = now(), "updatedAt" = now() {_HELD}""", id=job_id, worker=worker)


def fail(con, job_id: int, worker: str, error: str) -> None:
    con.run(f"""
        UPDATE "Job" SET
          status = (CASE WHEN attempts >= "maxAttempts" THEN 'DEAD' ELSE 'QUEUED' END)::"JobStatus",
          "runAfter" = now() + make_interval(secs => 30 * power(2, attempts)),
          "lastError" = :error, "leasedBy" = NULL, "leaseUntil" = NULL,
          "finishedAt" = CASE WHEN attempts >= "maxAttempts" THEN now() END, "updatedAt" = now()
        {_HELD}""", id=job_id, worker=worker, error=error)


def release(con, job_id: int, worker: str) -> None:
    """Hand a job back on shutdown without using up one of its attempts."""
    con.run(f"""UPDATE "Job" SET status = 'QUEUED', attempts = attempts - 1, "leasedBy" = NULL,
        "leaseUntil" = NULL, "runAfter" = now(), "updatedAt" = now() {_HELD}""", id=job_id, worker=worker)


class Context:
    """What a handler gets. `write()` is the only way it should change rows."""

    def __init__(self, settings, con, job: dict, worker: str, lost: threading.Event, tmp: str):
        self.settings, self.con, self.job, self.worker, self.tmp = settings, con, job, worker, tmp
        config = one(con, 'SELECT "ocrWorkers" FROM "OperationsSettings" WHERE id = 1')
        self.extraction = Config(ocr_workers=config["ocrWorkers"]) if config else Config()
        self.storage = Storage(settings)
        self._lost = lost

    def check(self) -> None:
        if self._lost.is_set():
            raise LeaseLost

    @contextmanager
    def write(self):
        """A transaction that starts with the lease-owner check."""
        with transaction(self.con) as con:
            if not con.run(f'SELECT id FROM "Job" {_HELD} FOR UPDATE', id=self.job["id"], worker=self.worker):
                raise LeaseLost
            yield con

    def complete(self, con) -> None:
        """Finish the job inside the transaction that wrote its last results."""
        complete(con, self.job["id"], self.worker)


def describe(error: BaseException) -> str:
    """For lastError: a type and a code, never messages (they can hold paths or text)."""
    code = error.code if isinstance(error, WorkerError) else None
    response = getattr(error, "response", None)
    if isinstance(response, dict):
        code = response.get("Error", {}).get("Code")
    return f"{type(error).__name__} {code}" if code else type(error).__name__


def _execute(settings: Settings, job: dict, worker: str, lost: threading.Event, tmp: str) -> None:
    con = None
    tag = f"job {job['id']} {job['type']}"
    try:
        con = connect(settings)
        try:
            HANDLERS[job["type"]](Context(settings, con, job, worker, lost, tmp))
        except LeaseLost:
            log.warning("%s: lease lost, stopping", tag)
        except JobPaused:
            release(con, job["id"], worker)
        except Exception as e:
            log.error("%s: attempt %s failed: %s", tag, job["attempts"], describe(e))
            close(con)
            con = connect(settings)
            fail(con, job["id"], worker, describe(e))
        else:
            complete(con, job["id"], worker)
            log.info("%s: finished", tag)
    except Exception as e:  # the lease runs out and the job is claimed again
        log.error("%s: could not record the result: %s", tag, describe(e))
    finally:
        close(con)


def _keep_alive(settings, job_id, worker, done: threading.Event, lost: threading.Event, every: float) -> None:
    con = None
    while not done.wait(every):
        try:
            con = con or connect(settings)
            if not heartbeat(con, job_id, worker) and not done.is_set():
                lost.set()
                break
            maintenance.heartbeat(con, settings.cache_dir)
        except Exception as e:  # try again at the next beat; write() is the real check
            log.warning("heartbeat failed: %s", describe(e))
            close(con)
            con = None
    close(con)


def run_job(settings: Settings, job: dict, worker: str, stopping=lambda: False,
            every: float = HEARTBEAT_SECONDS) -> bool:
    """Run a claimed job. False means shutdown interrupted it and it was released."""
    lost, done = threading.Event(), threading.Event()
    tmp = tempfile.mkdtemp(prefix="azt-job-")
    log.info("job %s %s: started, attempt %s", job["id"], job["type"], job["attempts"])
    threading.Thread(target=_keep_alive, args=(settings, job["id"], worker, done, lost, every), daemon=True).start()
    # The work runs beside the main thread so that SIGTERM is answered at once,
    # even while PDFium or Tesseract is busy.
    work_thread = threading.Thread(target=_execute, args=(settings, job, worker, lost, tmp), daemon=True)
    work_thread.start()
    deadline = time.monotonic() + (3600 if job["type"] == "edition.prepare" else 900)
    try:
        while work_thread.is_alive():
            if time.monotonic() >= deadline:
                log.error("job %s reached its time limit", job["id"])
                os._exit(1)  # the lease subsequently expires, retaining the attempt and checkpoints
            if stopping():
                done.set()
                con = connect(settings)
                release(con, job["id"], worker)  # waits for any write in progress
                close(con)
                lost.set()
                log.info("job %s: released for shutdown", job["id"])
                return False
            work_thread.join(0.2)
        return True
    finally:
        done.set()
        shutil.rmtree(tmp, ignore_errors=True)


def worker_id() -> str:
    return f"py-{socket.gethostname()}-{os.getpid()}-{secrets.token_hex(3)}"


def work(settings: Settings, stopping) -> None:
    """Claim and run jobs until `stopping()` is true."""
    worker, con = worker_id(), None
    log.info("worker %s waiting for jobs: %s", worker, ", ".join(HANDLERS))

    def pause():
        end = time.monotonic() + POLL_SECONDS
        while not stopping() and time.monotonic() < end:
            time.sleep(0.1)

    status_at = float("-inf")
    while not stopping():
        try:
            con = con or connect(settings)
            if time.monotonic() - status_at >= 60:
                maintenance.heartbeat(con, settings.cache_dir, scan=True)
                status_at = time.monotonic()
            reap(con)
            job = claim(con, list(HANDLERS), worker)
            if job is None:
                pause()
            elif not run_job(settings, job, worker, stopping):
                break
        except Exception as e:  # database restarting, or not migrated yet
            log.warning("queue unavailable: %s", describe(e))
            close(con)
            con = None
            pause()
    close(con)
