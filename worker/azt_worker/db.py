"""Small helpers over pg8000's native (autocommit) connection."""

from contextlib import contextmanager

from pg8000.native import Connection

from .config import Settings


def connect(settings: Settings) -> Connection:
    con = Connection(
        settings.db_user, host=settings.db_host, port=settings.db_port,
        database=settings.db_name, password=settings.db_password, timeout=60,
    )
    con.run("SET TIME ZONE 'UTC'")
    return con


def one(con: Connection, sql: str, **params) -> dict | None:
    rows = con.run(sql, **params)
    return dict(zip((c["name"] for c in con.columns), rows[0])) if rows else None


@contextmanager
def transaction(con: Connection):
    con.run("BEGIN")
    try:
        yield con
    except BaseException:
        try:
            con.run("ROLLBACK")
        except Exception:  # a broken connection has already rolled back
            pass
        raise
    con.run("COMMIT")


def close(con: Connection | None) -> None:
    try:
        if con:
            con.close()
    except Exception:
        pass
