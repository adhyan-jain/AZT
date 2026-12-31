"""CLI. JSON goes to stdout (or --out); failures are JSON with exit status 2."""

import argparse
import json
import logging
import os
import signal
import sys

from .errors import WorkerError


def parse_pages(spec: str | None) -> list[int] | None:
    if not spec:
        return None
    try:
        pages = []
        for part in spec.split(","):
            first, _, last = part.partition("-")
            pages += range(int(first), int(last or first) + 1)
    except ValueError:
        raise WorkerError("BAD_ARGUMENT", "pages look like 1,3-5") from None
    return pages


def run(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="azt_worker")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("preflight")
    p.add_argument("file")
    p.add_argument("--no-duplicates", action="store_true")
    p = sub.add_parser("extract")
    p.add_argument("file")
    p.add_argument("--pages")
    p.add_argument("--out", help="write page-NNN.json files here")
    p.add_argument("--cache", help="cache directory")
    p.add_argument("--debug", action="store_true")
    p.add_argument("--ocr-workers", type=int, default=2)
    p = sub.add_parser("render")
    p.add_argument("file")
    p.add_argument("--pages")
    p.add_argument("--out", required=True)
    p.add_argument("--preview-px", type=int, default=1600)
    p.add_argument("--thumb-px", type=int, default=320)
    p = sub.add_parser("evaluate")
    p.add_argument("labels")
    p.add_argument("result")
    p = sub.add_parser("layout")
    p.add_argument("file")
    p.add_argument("--cache")
    manifest = sub.add_parser("validate-bundle")
    manifest.add_argument("file")
    sub.add_parser("work", help="run queued jobs until SIGTERM")
    args = parser.parse_args(argv)

    if args.command == "work":
        return work()

    def emit(value, stream=sys.stdout):
        print(json.dumps(value, ensure_ascii=False), file=stream)

    if args.command == "evaluate":
        from .evaluation import evaluate

        with open(args.labels, encoding="utf-8") as reference, open(args.result, encoding="utf-8") as extracted:
            emit(evaluate(json.load(reference), json.load(extracted)))
        return 0
    if args.command == "validate-bundle":
        from tempfile import TemporaryDirectory

        from .intake import bundle

        with TemporaryDirectory() as directory:
            rows, errors = bundle(args.file, os.path.join(directory, "paper.pdf"))
            emit({"rows": len(rows), "errors": [{"line": line, "messageHi": message} for line, message in errors]})
        return 2 if errors else 0
    if args.command == "layout":
        from .imports import join_pages, read_layout
        from .layout import banners
        from .pdf import open_pdf, sha256_file

        sha = sha256_file(args.file)
        with open_pdf(args.file) as pdf:
            count = len(pdf)
        layouts = [read_layout(args.file, n, args.cache, sha) for n in range(1, count + 1)]
        if repeated := banners(layouts):
            layouts = [read_layout(args.file, n, args.cache, sha, repeated) for n in range(1, count + 1)]
        emit({"items": join_pages(layouts)})
        return 0
    if args.command == "preflight":
        from .preflight import preflight

        result = preflight(args.file, check_duplicates=not args.no_duplicates)
        emit(result.to_dict())
        return 0 if result.status == "ok" else 2

    pages = parse_pages(args.pages)
    if args.command == "render":
        from .render import render_pages

        emit({"pages": render_pages(args.file, args.out, pages,
                                    preview_px=args.preview_px, thumb_px=args.thumb_px)})
        return 0

    from .extract import Config, extract_page
    from .pdf import open_pdf, sha256_file

    with open_pdf(args.file) as pdf:
        count = len(pdf)
    sha = sha256_file(args.file)
    config = Config(debug=args.debug, ocr_workers=min(2, max(args.ocr_workers, 1)))
    status = 0
    for n in pages or range(1, count + 1):
        try:
            result = extract_page(args.file, n, config, cache_dir=args.cache, source_sha256=sha)
        except WorkerError as e:  # one bad page does not stop the others
            emit({"error": e.to_dict()})
            status = 2
            continue
        if args.out:
            os.makedirs(args.out, exist_ok=True)
            with open(os.path.join(args.out, f"page-{n:03d}.json"), "w", encoding="utf-8") as f:
                json.dump(result, f, ensure_ascii=False)
            emit({"page": n, "regions": len(result["regions"])})
        else:
            emit(result)
    return status


def work() -> int:
    from . import config as settings, jobs

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    for noisy in ("boto3", "botocore", "s3transfer", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    try:
        loaded = settings.load()
    except settings.ConfigError as e:
        raise WorkerError("CONFIG", str(e)) from None
    stop = []
    for number in (signal.SIGTERM, signal.SIGINT):
        signal.signal(number, lambda *_: stop.append(True))
    jobs.work(loaded, lambda: bool(stop))
    sys.stdout.flush()
    os._exit(0)  # do not wait for OCR threads of a released job


def main() -> int:
    try:
        return run(sys.argv[1:])
    except WorkerError as e:
        print(json.dumps({"error": e.to_dict()}))
    except OSError as e:  # e.g. an output or cache directory this user cannot write
        print(json.dumps({"error": {"code": "IO_ERROR", "message": type(e).__name__}}))
    except MemoryError:
        print(json.dumps({"error": {"code": "OUT_OF_MEMORY", "message": "memory limit reached"}}))
    except Exception as e:  # never a raw traceback; the type is enough to triage
        print(json.dumps({"error": {"code": "INTERNAL", "message": type(e).__name__}}))
    return 2


sys.exit(main())
