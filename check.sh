#!/usr/bin/env bash
# Runs every local check. Usage: ./check.sh [backend|frontend|worker ...]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

# Never inherit database or storage settings from the calling shell.
unset DATABASE_URL DIRECT_URL S3_ENDPOINT S3_PUBLIC_URL S3_BUCKET_NAME NODE_ENV MFA_REQUIRED

check_backend() {
  docker compose -f "$ROOT/docker-compose.yml" up -d --wait postgres storage
  cd "$ROOT/backend"
  npm run prisma:generate
  npm run typecheck
  npm test
  npm run rehearse
  npm run build
}

# Extension points: add the commands to the matching function.
check_frontend() {
  echo "frontend: no checks wired yet"
}

check_worker() {
  cd "$ROOT"
  docker compose up -d --wait postgres storage
  docker build -q --target test -t azt-worker-test worker >/dev/null
  # On the compose network, against a throwaway database the tests create and drop.
  docker run --rm --network azt_default --memory 2g --memory-swap 2g --cpus 2 \
    --user "$(id -u):$(id -g)" \
    -v "$TMPDIR:/tmp" -v "$ROOT/backend/prisma/migrations:/app/migrations:ro" \
    -e HOME=/tmp \
    -e TEST_DATABASE_URL=postgresql://azt:azt-local-only@postgres:5432/postgres \
    -e TEST_S3_ENDPOINT=http://storage:7070 \
    azt-worker-test -q tests
}

targets=("$@")
[ ${#targets[@]} -gt 0 ] || targets=(backend frontend worker)
for target in "${targets[@]}"; do
  echo "== $target"
  # Keep temp files in the repo: /tmp is often a small, quota-limited tmpfs.
  export TMPDIR="$ROOT/.local/tmp/$target"
  mkdir -p "$TMPDIR"
  ("check_$target")
done
echo "All requested checks passed."
