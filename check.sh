#!/usr/bin/env bash
# Runs every local check. Usage: ./check.sh [backend|frontend|worker ...]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

# Never inherit database or storage settings from the calling shell.
unset DATABASE_URL DIRECT_URL S3_ENDPOINT S3_PUBLIC_URL S3_BUCKET_NAME NODE_ENV MFA_REQUIRED

check_backend() {
  docker compose -f "$ROOT/docker-compose.yml" up -d --wait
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
  echo "worker: no checks wired yet"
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
