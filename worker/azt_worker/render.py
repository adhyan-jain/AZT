"""Page previews and thumbnails, trimmed, with a hard cap on pixels."""

import os

from PIL import Image

from .errors import WorkerError
from .geometry import page_geometry
from .pdf import get_page, open_pdf

MAX_PIXELS = 24_000_000  # about 70 MB as RGB


def render_trimmed(page, geo, scale: float, *, grayscale: bool = False) -> Image.Image:
    """Render the trim box at `scale` px/pt, reduced if it would exceed MAX_PIXELS."""
    w, h = geo.size
    scale = min(scale, (MAX_PIXELS / (w * h)) ** 0.5)
    bitmap = page.render(scale=scale, crop=geo.render_crop(), grayscale=grayscale, rev_byteorder=True)
    img = bitmap.to_pil().convert("L" if grayscale else "RGB")  # copies out of the bitmap
    bitmap.close()
    return img


def render_region(page, geo, box, *, longest: int = 1600) -> Image.Image:
    """One area of the page from the PDF itself. `box` is (x0, y0, x1, y1) as fractions of the page as shown.
    At most `longest` px on the longer side, and never more than 300 dpi."""
    x0, y0, x1, y1 = box
    w, h = geo.size
    left, bottom, right, top = geo.render_crop()
    bitmap = page.render(scale=min(longest / max((x1 - x0) * w, (y1 - y0) * h), 300 / 72), rev_byteorder=True,
                         crop=(left + x0 * w, bottom + (1 - y1) * h, right + (1 - x1) * w, top + y0 * h))
    img = bitmap.to_pil().convert("RGB")
    bitmap.close()
    return img


def render_pages(path: str, out_dir: str, pages: list[int] | None = None, *,
                 preview_px: int = 1600, thumb_px: int = 320) -> list[dict]:
    """Write page-NNN.jpg and page-NNN.thumb.jpg, one page in memory at a time.
    Sizes are the longest side in pixels."""
    if not 0 < thumb_px <= preview_px <= 6000:
        raise WorkerError("BAD_ARGUMENT", "need 0 < thumb <= preview <= 6000 px")
    doc = open_pdf(path)
    os.makedirs(out_dir, exist_ok=True)
    results = []
    for n in pages or range(1, len(doc) + 1):
        page = get_page(doc, n)
        geo = page_geometry(page)
        img = render_trimmed(page, geo, preview_px / max(geo.size))
        page.close()
        entry = {"page": n, "width": img.width, "height": img.height,
                 "preview": f"page-{n:03d}.jpg", "thumbnail": f"page-{n:03d}.thumb.jpg"}
        img.save(os.path.join(out_dir, entry["preview"]), quality=85)
        img.thumbnail((thumb_px, thumb_px))
        img.save(os.path.join(out_dir, entry["thumbnail"]), quality=80)
        results.append(entry)
    return results
