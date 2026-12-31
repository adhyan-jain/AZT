"""Stage 1: decide whether a file can be processed, and describe its pages."""

import os
from dataclasses import asdict, dataclass, field
from statistics import median

import numpy as np
import pypdfium2.raw as raw

from . import __version__
from .errors import WorkerError
from .geometry import page_geometry
from .pdf import get_page, open_pdf, sha256_file

MAX_PAGES = 200


@dataclass
class Issue:
    code: str
    severity: str  # "error" | "warning"
    message: str
    page: int | None = None


@dataclass
class PageInfo:
    page: int
    width_pt: float
    height_pt: float
    rotation: int
    media_box: list[float]
    crop_box: list[float]
    trim_box: list[float]
    trim_source: str
    double_spread: bool = False
    print_label: str | None = None


@dataclass
class PreflightResult:
    status: str = "rejected"  # "ok" | "rejected"
    sha256: str | None = None
    size_bytes: int = 0
    page_count: int = 0
    pages: list[PageInfo] = field(default_factory=list)
    duplicate_groups: list[list[int]] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)
    engine: str = f"azt_worker/{__version__}"
    schema: str = "azt.preflight/1"

    def to_dict(self) -> dict:
        return asdict(self)


def _signature(page, geo) -> tuple[np.ndarray, str]:
    """Tiny grey rendering plus the page text, to spot repeated pages."""
    w, h = geo.size
    img = page.render(scale=96 / max(w, h), crop=geo.render_crop(), grayscale=True).to_numpy()
    text = page.get_textpage().get_text_bounded(*geo.trim_box)
    return np.asarray(img, dtype=np.int16).reshape(img.shape[0], img.shape[1]).copy(), text


def preflight(path: str, *, check_duplicates: bool = True, max_pages: int = MAX_PAGES) -> PreflightResult:
    """Never raises for a bad input: problems come back as `issues`."""
    result = PreflightResult()
    try:
        _inspect(path, result, check_duplicates, max_pages)
    except WorkerError as e:
        result.issues.append(Issue(e.code, "error", e.message, e.page))
    except Exception as e:  # a parser bug must not surface as a traceback
        result.issues.append(Issue("INTERNAL", "error", type(e).__name__))
    result.status = "rejected" if any(i.severity == "error" for i in result.issues) else "ok"
    return result


def _inspect(path, result, check_duplicates, max_pages):
    if os.path.isfile(path):
        result.size_bytes = os.path.getsize(path)
        result.sha256 = sha256_file(path)
    doc = open_pdf(path)

    def warn(code, message, page=None):
        result.issues.append(Issue(code, "warning", message, page))

    if raw.FPDF_GetSecurityHandlerRevision(doc.raw) != -1:
        warn("ENCRYPTED_NO_PASSWORD", "encrypted, but opens without a password")
    with open(path, "rb") as f:
        f.seek(max(result.size_bytes - 2048, 0))
        if b"%%EOF" not in f.read():
            warn("TRUNCATED", "no end-of-file marker; content may be missing")
    result.page_count = len(doc)
    if not result.page_count:
        raise WorkerError("EMPTY", "document has no pages")
    if result.page_count > max_pages:
        raise WorkerError("TOO_MANY_PAGES", f"more than {max_pages} pages")

    seen: list[tuple[int, np.ndarray, str]] = []
    for n in range(1, result.page_count + 1):
        try:
            page = get_page(doc, n)
            geo = page_geometry(page)
            w, h = geo.size
            label = (doc.get_page_label(n - 1) or "").strip()
            result.pages.append(
                PageInfo(n, round(w, 3), round(h, 3), geo.rotation, *[
                    [round(v, 3) for v in box] for box in (geo.media_box, geo.crop_box, geo.trim_box)
                ], geo.trim_source, print_label=label[:32] or None)
            )
            if geo.rotation:
                warn("ROTATED", f"page is rotated {geo.rotation} degrees", n)
            if geo.trim_source == "cropbox":
                warn("NO_TRIM_BOX", "no trim box or crop marks; using the crop box", n)
            if check_duplicates:
                thumb, text = _signature(page, geo)
                for other, t2, text2 in seen:
                    if t2.shape == thumb.shape and text2 == text and np.abs(t2 - thumb).mean() < 2.0:
                        for group in result.duplicate_groups:
                            if other in group:
                                group.append(n)
                                break
                        else:
                            result.duplicate_groups.append([other, n])
                        warn("DUPLICATE_PAGE", f"looks identical to page {other}", n)
                        break
                seen.append((n, thumb, text))
            page.close()
        except WorkerError as e:
            result.issues.append(Issue(e.code, "error", e.message, n))
        except Exception as e:
            result.issues.append(Issue("PAGE_UNREADABLE", "error", type(e).__name__, n))

    if not result.pages:
        return
    labels = [p.print_label for p in result.pages]
    for p in result.pages:
        if not p.print_label:
            warn("MISSING_PAGE_LABEL", "no explicit PDF page label", p.page)
        elif labels.count(p.print_label) > 1:
            warn("REPEATED_PAGE_LABEL", "explicit PDF page label is repeated", p.page)
    mw = median(p.width_pt for p in result.pages)
    mh = median(p.height_pt for p in result.pages)
    for p in result.pages:
        # A spread is about twice as wide as its neighbours, or landscape in a portrait issue.
        if p.width_pt > 1.6 * mw or (p.width_pt > 1.2 * p.height_pt and mh > mw):
            p.double_spread = True
            warn("DOUBLE_SPREAD", "page looks like a double spread", p.page)
        elif abs(p.width_pt - mw) > 3 or abs(p.height_pt - mh) > 3:
            warn("PAGE_SIZE_DIFFERS", "trim size differs from the rest of the issue", p.page)
