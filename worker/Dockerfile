# AZT extraction worker.
#
# Build:  docker build -t azt-worker worker            (runtime image)
#         docker build -t azt-worker-test --target test worker
# Run with resource limits, a read-only root and the source mounted read-only.
# The image runs as uid 10001; --user lets it write to a directory you own.
#   docker run --rm --network none --read-only --tmpfs /tmp:size=512m \
#     --user "$(id -u):$(id -g)" \
#     --memory 2g --memory-swap 2g --cpus 2 --pids-limit 256 \
#     --cap-drop ALL --security-opt no-new-privileges \
#     -v /path/issue.pdf:/in/issue.pdf:ro -v /path/out:/out \
#     azt-worker extract /in/issue.pdf --pages 1 --cache /out/cache
# Limits: one page is processed at a time; OCR is single-threaded per process
# (OMP_THREAD_LIMIT=1). 2 GB / 2 CPUs is comfortably above the measured peak.
FROM python:3.13-slim-bookworm AS runtime

# tesseract 5.x with Hindi and English data (Apache-2.0).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-hin tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY azt_worker ./azt_worker
RUN useradd --uid 10001 --create-home worker && install -d -o worker -g worker /cache
USER 10001
ENTRYPOINT ["python", "-m", "azt_worker"]

FROM runtime AS test
USER root
# Noto Sans Devanagari (SIL OFL 1.1) for synthetic Hindi fixtures.
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-core && rm -rf /var/lib/apt/lists/*
COPY requirements-dev.txt .
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY tests ./tests
USER 10001
ENTRYPOINT ["python", "-m", "pytest", "-p", "no:cacheprovider"]
CMD ["-q", "tests"]

# Default target is the runtime image.
FROM runtime
