"""On-disk JSON cache keyed by source hash, page, stage, config and versions."""

import hashlib
import json
import os
import tempfile


def cache_key(source_sha256: str, page: int, stage: str, config: dict, versions: dict) -> str:
    blob = json.dumps([source_sha256, page, stage, config, versions], sort_keys=True)
    return hashlib.sha256(blob.encode()).hexdigest()


def cached(directory: str | None, key: str, compute) -> tuple[dict, bool]:
    """Return (value, hit). A damaged entry is recomputed."""
    if not directory:
        return compute(), False
    path = os.path.join(directory, key[:2], key + ".json")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f), True
    except (OSError, ValueError):
        pass
    value = compute()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False)
    os.replace(tmp, path)
    return value, False
