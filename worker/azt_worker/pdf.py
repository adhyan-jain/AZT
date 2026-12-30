"""Opening documents with typed failures."""

import hashlib
import os

import pypdfium2 as pdfium
import pypdfium2.raw as raw

from .errors import WorkerError


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def open_pdf(path: str) -> pdfium.PdfDocument:
    if not os.path.isfile(path):
        raise WorkerError("FILE_NOT_FOUND", "no such file")
    with open(path, "rb") as f:
        if b"%PDF-" not in f.read(1024):
            raise WorkerError("NOT_PDF", "missing %PDF signature")
    try:
        return pdfium.PdfDocument(path)
    except pdfium.PdfiumError as e:
        if getattr(e, "err_code", None) == raw.FPDF_ERR_PASSWORD:
            raise WorkerError("ENCRYPTED", "password required") from None
        raise WorkerError("CORRUPT", "PDF structure cannot be read") from None


def get_page(doc: pdfium.PdfDocument, number: int):
    """1-based page number."""
    if not 1 <= number <= len(doc):
        raise WorkerError("PAGE_OUT_OF_RANGE", f"document has {len(doc)} pages", number)
    try:
        return doc[number - 1]
    except pdfium.PdfiumError:
        raise WorkerError("PAGE_UNREADABLE", "page cannot be loaded", number) from None
