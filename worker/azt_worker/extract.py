"""Stage 2b: one page -> regions with verified Unicode text."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass

import pypdfium2.raw as raw
from PIL import Image, ImageDraw
from pypdfium2 import version as pdfium_version

from . import __version__, legacy, ocr, quality
from .cache import cache_key, cached
from .geometry import TILE_SHARE, join_tiles, page_geometry
from .pdf import get_page, open_pdf, sha256_file
from .render import render_trimmed
from .spans import Block, read_page, union

RENDER_SCALE = 4.0  # px per pt (288 dpi)
MAX_IMAGE_OCR_PIXELS = 6_000_000  # full-page adverts otherwise take about a minute


@dataclass(frozen=True)
class Config:
    lang: str = "hin+eng"
    ocr_workers: int = 2
    min_image_area: float = TILE_SHARE  # of the page, before an image is OCRed
    debug: bool = False  # adds ocr_check_text to text regions, for evaluation


def versions() -> dict:
    return {
        "engine": f"azt_worker/{__version__}",
        "pdfium": str(pdfium_version.PDFIUM_INFO),
        "tesseract": ocr.version(),
        "mapping": legacy.MAPPING_VERSION,
    }


def extract_page(path: str, number: int, config: Config = Config(), *,
                 cache_dir: str | None = None, source_sha256: str | None = None) -> dict:
    """Extract page `number` (1-based). Raises WorkerError."""
    sha = source_sha256 or sha256_file(path)
    settings = {k: v for k, v in asdict(config).items() if k != "ocr_workers"}
    key = cache_key(sha, number, "extract", settings, versions())
    return cached(cache_dir, key, lambda: _extract(path, sha, number, config))[0]


def _extract(path: str, sha: str, number: int, config: Config) -> dict:
    doc = open_pdf(path)
    page = get_page(doc, number)
    geo = page_geometry(page)
    text = read_page(page, geo)
    images = _image_boxes(page, geo, config.min_image_area)
    canvas = render_trimmed(page, geo, RENDER_SCALE, grayscale=True)
    scale = canvas.width / geo.size[0]
    page.close()

    with ThreadPoolExecutor(max_workers=config.ocr_workers) as pool:
        regions = list(pool.map(lambda b: _text_region(b, canvas, scale, config), text.blocks))
        warnings = list(text.warnings)
        regions += _image_regions(images, text.blocks, canvas, scale, config, pool, warnings)

    width, height = geo.size
    # Top to bottom, left to right as a reader holds the page, also for a sideways scan.
    turn = next((r["ocr_rotation"] for r in regions if r.get("ocr_rotation")), 0)

    def reading_key(region):
        x0, y0, x1, y1 = region["bbox"]
        return {0: (y0, x0), 90: (-x1, y0), 180: (-y1, -x1), 270: (x0, -y1)}[turn]

    regions.sort(key=reading_key)
    for i, region in enumerate(regions, 1):
        region["id"] = f"p{number}-r{i:03d}"
        for item in (region, *region["lines"]):
            x0, y0, x1, y1 = item["bbox"]
            item["bbox"] = [round(min(max(v, 0.0), 1.0), 5) for v in (x0 / width, y0 / height, x1 / width, y1 / height)]
    return {
        "schema": "azt.page/1",
        **versions(),
        "source_sha256": sha,
        "page": number,
        "geometry": {
            "width_pt": round(width, 3), "height_pt": round(height, 3), "rotation": geo.rotation,
            "trim_box_pt": [round(v, 3) for v in geo.trim_box], "trim_source": geo.trim_source,
            "transform": geo.transform,
        },
        "regions": regions,
        "warnings": warnings,
    }


def _crop(canvas, scale, block: Block) -> Image.Image:
    """Cut a block out, blank everything its lines do not cover (wrapped-around
    photos, neighbouring columns) and resample so the type is about 44 px high."""
    size = block.size
    pad_x, pad_y = 0.12 * size, 0.18 * size  # matras reach above the nominal box
    x0, y0, x1, y1 = block.bbox
    left, top = max(int((x0 - pad_x) * scale), 0), max(int((y0 - pad_y) * scale), 0)
    img = canvas.crop((left, top, min(int((x1 + pad_x) * scale) + 1, canvas.width),
                       min(int((y1 + pad_y) * scale) + 1, canvas.height)))
    mask = Image.new("1", img.size, 0)
    draw = ImageDraw.Draw(mask)
    for line in block.lines:
        a, b, c, d = line.bbox
        draw.rectangle([(a - pad_x) * scale - left, (b - pad_y) * scale - top,
                        (c + pad_x) * scale - left, (d + pad_y) * scale - top], fill=1)
    histogram, total = img.histogram(mask), 0
    half = sum(histogram) / 2
    for level, count in enumerate(histogram):
        total += count
        if total >= half:
            break
    img = Image.composite(img, Image.new("L", img.size, level), mask)
    if level < 110:  # light type on a dark ground
        img, level = img.point(lambda v: 255 - v), 255 - level
    factor = min(max(44 / max(size, 1), 0.8), 5.0) / scale
    img = img.resize((max(int(img.width * factor), 8), max(int(img.height * factor), 8)), Image.LANCZOS)
    framed = Image.new("L", (img.width + 30, img.height + 30), level)
    framed.paste(img, (15, 15))
    return framed


def _read_block(img: Image.Image, candidate: str, lines: int, lang: str) -> ocr.OcrResult:
    """OCR a block; if it disagrees with the text layer, try again stretched
    sideways, which is what Tesseract needs for condensed headline faces."""
    psm = 7 if lines == 1 else 6
    result = ocr.recognise(img, lang=lang, psm=psm)
    score = quality.agreement(candidate, result.text)
    if score is None or score >= 0.8:
        return result
    wide = img.resize((int(img.width * 1.5), img.height), Image.LANCZOS)
    again = ocr.recognise(wide, lang=lang, psm=psm)
    return again if (quality.agreement(candidate, again.text) or 0) > score else result


def _text_region(block: Block, canvas, scale, config: Config) -> dict:
    size, angle = block.size, block.lines[0].angle
    img = _crop(canvas, scale, block)
    if angle:  # read rotated type upright
        img = img.rotate(-angle, expand=True, fillcolor=255)

    fonts: Counter = Counter()
    colors: Counter = Counter()
    legacy_chars = unvalidated = 0
    lines, unmapped, conversion_warnings = [], [], []
    for line in block.lines:
        for c in line.chars:
            fonts[c.font] += 1
            colors[c.color] += 1
            if legacy.is_legacy_font(c.font):
                legacy_chars += 1
                unvalidated += legacy.legacy_table(c.font) is None
        runs = line.runs()
        converted, missing, codes = legacy.convert(runs)
        unmapped += missing
        conversion_warnings += codes
        lines.append({
            "bbox": line.bbox,
            "text": quality.normalize(converted),
            "raw_text": "".join(t for _, t in runs),
            "size_pt": line.size,
            "color": line.chars[0].color,
            "font": Counter(c.font for c in line.chars).most_common(1)[0][0],
        })
    candidate = "\n".join(l["text"] for l in lines)
    raw_text = "\n".join(l["raw_text"] for l in lines)
    kind = "unvalidated" if unvalidated else ("validated" if legacy_chars else "none")
    result = _read_block(img, candidate, len(lines), config.lang)
    method, confidence, warnings = quality.decide(
        candidate, legacy=kind, unmapped=len(unmapped), ocr_text=result.text, ocr_conf=result.conf)
    region = {
        "id": "", "bbox": block.bbox, "angle": angle, "source": "text", "method": method,
        "text": candidate, "raw_text": raw_text, "confidence": confidence,
        "ocr_agreement": _round(quality.agreement(candidate, result.text)), "ocr_confidence": round(result.conf, 1),
        "fonts": dict(fonts), "size_pt": size, "color": colors.most_common(1)[0][0],
        "lines": lines, "unmapped": unmapped, "warnings": sorted(set(warnings + conversion_warnings)),
    }
    if config.debug:
        region["ocr_check_text"] = quality.normalize(result.text)
    if method == "ocr":
        region["text"] = quality.normalize(result.text)
        region["raw_text"] = result.text
        region["native_raw_text"] = raw_text
        # OCR lines carry no reliable geometry of their own here; keep native line boxes.
        texts = region["text"].split("\n")
        if len(texts) == len(lines):
            for line, t in zip(lines, texts):
                line["text"], line["raw_text"] = t, t
        else:
            region["lines"] = [{
                "bbox": block.bbox, "text": region["text"], "raw_text": result.text,
                "size_pt": size, "color": region["color"], "font": lines[0]["font"],
            }]
    return region


def _round(v):
    return None if v is None else round(v, 3)


def _image_boxes(page, geo, min_area: float) -> list[tuple]:
    """View rectangles of large placed images (scans, pasted-in matter)."""
    width, height = geo.size
    boxes = []
    for obj in page.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=1):
        x0, y0, x1, y1 = geo.view_rect(*obj.get_bounds())
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, width), min(y1, height)
        if x1 > x0 and y1 > y0:
            boxes.append((x0, y0, x1, y1))
    least = min_area * width * height
    boxes = [b for b in join_tiles(boxes, least) if (b[2] - b[0]) * (b[3] - b[1]) >= least]
    # Overlapping images (scan strips, layered art) are read once, as one area.
    merged: list[tuple] = []
    for box in boxes:
        while True:
            hit = next((m for m in merged if min(box[2], m[2]) - max(box[0], m[0]) > 1
                        and min(box[3], m[3]) - max(box[1], m[1]) > 1), None)
            if hit is None:
                break
            merged.remove(hit)
            box = union([box, hit])
        merged.append(box)
    return merged


def _image_regions(images, blocks, canvas, scale, config, pool, warnings) -> list[dict]:
    """OCR what the native text does not cover, so nothing is read twice."""
    native = sum(len(l.chars) for b in blocks for l in b.lines)
    whole_page = not blocks or (native < 20 and bool(images))  # a scan with a stray stamp
    if whole_page:
        images = [(0.0, 0.0, canvas.width / scale, canvas.height / scale)]
    if not images:
        return []
    masked = canvas.copy()
    draw = ImageDraw.Draw(masked)
    for block in blocks:
        for line in block.lines:
            x0, y0, x1, y1 = line.bbox
            draw.rectangle([x0 * scale - 2, y0 * scale - 2, x1 * scale + 2, y1 * scale + 2], fill=255)

    def read(box):
        px = tuple(int(v * scale) for v in box)
        img = masked.crop(px)
        shrink = min((MAX_IMAGE_OCR_PIXELS / (img.width * img.height)) ** 0.5, 1.0)
        if shrink < 1:
            img = img.resize((int(img.width * shrink), int(img.height * shrink)), Image.LANCZOS)
        px_per_pt = scale * shrink
        turn = deskew = 0
        if whole_page:
            turn = ocr.orientation(img)
        upright = img.rotate(turn, expand=True) if turn else img
        if whole_page:
            deskew = ocr.skew_angle(upright)
        angle = turn + deskew
        if angle:
            upright = img.rotate(angle, expand=True, fillcolor=255)
        result = ocr.recognise(upright, lang=config.lang, psm=3)
        groups: dict[int, list] = {}
        for line in result.lines:
            groups.setdefault(line.block, []).append(line)
        found = []
        for lines in groups.values():
            block = ocr.OcrResult(lines)
            # Photographs produce low-confidence noise; keep only real text.
            if block.conf < (40 if whole_page else 65) or len(quality.comparison_key(block.text)) < (3 if whole_page else 20):
                continue
            out_lines = []
            for line in lines:
                x0, y0, x1, y1 = ocr.unrotate_box(line.bbox, angle, img.size, upright.size) if angle else line.bbox
                left, top = px[0] / scale, px[1] / scale
                out_lines.append({
                    "bbox": (left + x0 / px_per_pt, top + y0 / px_per_pt, left + x1 / px_per_pt, top + y1 / px_per_pt),
                    "text": quality.normalize(line.text), "raw_text": line.text,
                    "size_pt": round((line.bbox[3] - line.bbox[1]) / px_per_pt, 1), "color": None, "font": None,
                })
            codes = ["FROM_IMAGE"]
            if turn:
                codes.append("ORIENTATION_CORRECTED")
            if deskew:
                codes.append("DESKEWED")
            if block.conf < 70:
                codes.append("LOW_OCR_CONFIDENCE")
            found.append({
                "id": "", "bbox": union([l["bbox"] for l in out_lines]), "angle": 0, "source": "image",
                "method": "ocr", "text": "\n".join(l["text"] for l in out_lines), "raw_text": block.text,
                "confidence": round(block.conf / 100, 3), "ocr_agreement": None,
                "ocr_confidence": round(block.conf, 1), "ocr_rotation": turn, "ocr_deskew": round(deskew, 2),
                "fonts": {}, "size_pt": sorted(l["size_pt"] for l in out_lines)[len(out_lines) // 2],
                "color": None, "lines": out_lines, "unmapped": [], "warnings": codes,
            })
        return found

    regions = [r for found in pool.map(read, images) for r in found]
    if whole_page:
        warnings.append({"code": "NO_NATIVE_TEXT", "native_chars": native})
    return regions
