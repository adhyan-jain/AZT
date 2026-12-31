"""Status and bounded maintenance of extraction cache files."""

import re
from contextlib import suppress
from pathlib import Path

PAGE_DIR = re.compile(r"[a-f0-9]{2}")
PAGE_FILE = re.compile(r"[a-f0-9]{64}\.json")
SOURCE_FILE = re.compile(r"file-\d+-[a-f0-9]{0,16}\.pdf")


def cache_entries(directory):
    if not directory or not Path(directory).is_dir():
        return
    for folder in Path(directory).iterdir():
        if folder.is_symlink() or not folder.is_dir():
            continue
        pattern = SOURCE_FILE if folder.name == "sources" else PAGE_FILE if PAGE_DIR.fullmatch(folder.name) else None
        if pattern is None:
            continue
        for file in folder.iterdir():
            if pattern.fullmatch(file.name) and not file.is_symlink() and file.is_file():
                with suppress(FileNotFoundError):
                    yield file, file.stat()


def heartbeat(con, directory, scan=False):
    con.run("""
        INSERT INTO "WorkerStatus" (kind, "heartbeatAt") VALUES ('extraction', now())
        ON CONFLICT (kind) DO UPDATE SET "heartbeatAt" = now()""")
    if scan:
        total = count = 0
        try:
            for _, stat in cache_entries(directory):
                total += stat.st_size
                count += 1
        except OSError:
            return
        con.run("""
            UPDATE "WorkerStatus" SET "cacheBytes" = :total, "cacheEntries" = :count, "cacheAt" = now()
            WHERE kind = 'extraction'""", total=total, count=count)


def prune(ctx):
    payload = ctx.job["payload"]
    limit, days = payload["limit"], payload["days"]
    if type(limit) is not int or type(days) is not int or not (1 <= limit <= 10000 and 1 <= days <= 365):
        raise ValueError("Invalid cache limits")
    with ctx.write() as con:
        cutoff = con.run("SELECT extract(epoch FROM now())")[0][0] - days * 86400
        deleted = 0
        for path, stat in cache_entries(ctx.settings.cache_dir):
            with suppress(FileNotFoundError):
                if stat.st_mtime >= cutoff or path.stat() != stat:
                    continue
                path.unlink()
                deleted += 1
            if deleted >= limit:
                break
        heartbeat(con, ctx.settings.cache_dir, scan=True)
        ctx.complete(con)
