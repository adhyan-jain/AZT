#!/bin/sh
# usage: tools/evaluate.sh ISSUE.pdf LABEL PAGE...
# Output goes to <repo>/.local/eval/LABEL (ignored by git). Build first:
#   docker build -t azt-worker worker
set -eu
pdf=$(readlink -f "$1"); label=$2; shift 2
tools=$(cd "$(dirname "$0")" && pwd)
out=$(cd "$tools/../.." && pwd)/.local/eval/$label
mkdir -p "$out"
for page in "$@"; do
  docker run --rm --network none --memory 2g --memory-swap 2g --cpus 2 --user "$(id -u)" \
    -e PYTHONPATH=/app --entrypoint python -v "$pdf":/in/issue.pdf:ro -v "$out":/out -v "$tools":/tools:ro \
    azt-worker /tools/evaluate.py page /in/issue.pdf "$page" /out
done
