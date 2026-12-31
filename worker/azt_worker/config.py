"""Settings from the environment. Only local database and storage hosts are accepted."""

import os
from dataclasses import dataclass
from urllib.parse import parse_qs, unquote, urlsplit

# Same list as backend/src/lib/envGuard.ts.
LOCAL_HOSTS = {"localhost", "127.0.0.1", "postgres", "storage"}


class ConfigError(Exception):
    """Never carries a value: values may contain credentials."""


@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_user: str
    db_password: str
    db_name: str
    s3_endpoint: str
    bucket: str
    access_key: str
    secret_key: str
    region: str
    cache_dir: str | None
    clamd_socket: str | None = None
    scan_required: bool = False


def _local_url(env, name: str, schemes: set[str]):
    try:
        url = urlsplit(env[name])
        url.port  # raises on a bad port
    except (KeyError, ValueError):
        raise ConfigError(f"{name} is missing or not a URL") from None
    if url.scheme not in schemes:
        raise ConfigError(f"{name} has the wrong scheme")
    if url.hostname not in LOCAL_HOSTS:
        raise ConfigError(f"{name} points at a non-local host")
    if {"host", "hostaddr"} & parse_qs(url.query).keys():
        raise ConfigError(f"{name} overrides the host in its query string")
    return url


def load(env=os.environ) -> Settings:
    db = _local_url(env, "DATABASE_URL", {"postgresql", "postgres"})
    _local_url(env, "S3_ENDPOINT", {"http", "https"})
    missing = [n for n in ("S3_BUCKET_NAME", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY") if not env.get(n)]
    if missing:
        raise ConfigError(f"{missing[0]} is not set")
    require_scan = env.get("WORKER_REQUIRE_SCAN", "false").lower()
    if require_scan not in ("true", "false"):
        raise ConfigError("WORKER_REQUIRE_SCAN needs true or false")
    return Settings(
        db_host=db.hostname, db_port=db.port or 5432,
        db_user=unquote(db.username or ""), db_password=unquote(db.password or ""),
        db_name=db.path.lstrip("/"),
        s3_endpoint=env["S3_ENDPOINT"], bucket=env["S3_BUCKET_NAME"],
        access_key=env["AWS_ACCESS_KEY_ID"], secret_key=env["AWS_SECRET_ACCESS_KEY"],
        region=env.get("AWS_REGION") or "us-east-1",
        cache_dir=env.get("WORKER_CACHE_DIR") or None,
        clamd_socket=env.get("WORKER_CLAMD_SOCKET") or None,
        scan_required=require_scan == "true",
    )
