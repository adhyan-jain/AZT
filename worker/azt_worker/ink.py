"""Placed images, outlined glyphs and unexplained ink in page view coordinates."""

import ctypes
from statistics import median

import numpy as np
import pypdfium2.raw as raw
from PIL import Image, ImageDraw, ImageOps

from . import ocr, quality
from .geometry import TILE_SHARE, join_tiles
from .spans import union

PHOTO_SHARE = 0.004
GRID = 112


def area(box):
    return (box[2] - box[0]) * (box[3] - box[1])


def object_box(obj, geo):
    x0, y0, x1, y1 = geo.view_rect(*obj.get_bounds())
    width, height = geo.size
    return max(x0, 0), max(y0, 0), min(x1, width), min(y1, height)


def placed_images(page, geo, ocr_share=TILE_SHARE):
    width, height = geo.size
    large = ocr_share * width * height
    photos, tiles = [], []
    for obj in page.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=1):
        box = object_box(obj, geo)
        w, h = box[2] - box[0], box[3] - box[1]
        if min(w, h) <= 0:
            continue
        px_w, px_h = obj.get_px_size()
        if w * h >= PHOTO_SHARE * width * height and min(w, h) >= .28 * max(w, h) and min(px_w, px_h) >= 64:
            photos.append(box)
        else:
            tiles.append(box)
    tiles = [b for b in join_tiles(tiles, large) if area(b) >= large]
    return photos + tiles


def _filled(path):
    mode, stroke = ctypes.c_int(), ctypes.c_int()
    rgba = [ctypes.c_uint() for _ in range(4)]
    return (raw.FPDFPath_GetDrawMode(path, mode, stroke) and mode.value
            and raw.FPDFPageObj_GetFillColor(path, *rgba) and rgba[3].value >= 48)


def outline_rows(page, geo, native, images):
    """Find lines of similarly sized, filled glyphs, split at column gaps."""
    width, height = geo.size
    scale = min(width, height)
    band = .04 * scale
    coverage = {}
    for box in [line.bbox for block in native for line in block.lines] + images:
        for index in range(int(box[1] / band), int(box[3] / band) + 1):
            coverage.setdefault(index, []).append(box)

    glyphs = []
    narrow = {}
    for obj in page.get_objects(filter=[raw.FPDF_PAGEOBJ_PATH], max_depth=1):
        box = object_box(obj, geo)
        w, h = box[2] - box[0], box[3] - box[1]
        if not (.002 * scale <= h <= .095 * scale and 0 < w <= 2.8 * h and _filled(obj.raw)):
            continue
        x, y = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        index = int(y / band)
        if any(a <= x <= c and b <= y <= d for a, b, c, d in coverage.get(index, ())):
            continue
        if w < .16 * h:
            narrow.setdefault(index, []).append(box)
        else:
            glyphs.append(box)

    rows = []
    active = []
    for box in sorted(glyphs, key=lambda b: (b[3], b[0])):
        h = box[3] - box[1]
        active = [(bottom, size, row) for bottom, size, row in active if box[3] - bottom <= .32 * size]
        match = next((row for bottom, size, row in active
                      if .52 * size <= h <= 1.9 * size and box[3] - bottom <= .32 * h), None)
        if match is None:
            match = []
            rows.append(match)
            active.append((box[3], h, match))
        match.append(box)

    lines = []
    for row in rows:
        if len(row) < 5:
            continue
        size = median(b[3] - b[1] for b in row)
        pieces = []
        for glyph in sorted(row):
            if pieces and glyph[0] > max(b[2] for b in pieces[-1][-4:]) + 2.1 * size:
                pieces.append([])
            if not pieces:
                pieces.append([])
            pieces[-1].append(glyph)
        for piece in pieces:
            shapes = {(round((b[2] - b[0]) / size, 1), round((b[3] - b[1]) / size, 1)) for b in piece}
            if len(piece) >= 5 and len(shapes) >= 3:
                x0, y0, x1, y1 = union(piece)
                marks = []
                for index in range(int(y0 / band), int(y1 / band) + 1):
                    for a, b, c, d in narrow.get(index, ()):
                        h = d - b
                        gap = max(a - x1, x0 - c)
                        if (.5 * size <= h <= 1.35 * size and 0 <= gap <= .5 * size
                                and min(y1, d) - max(y0, b) >= .7 * h):
                            marks.append((a, b, c, d))
                x0, y0, x1, y1 = union([(x0, y0, x1, y1), *marks])
                # Detached vowel signs can reach below the glyphs that establish the row.
                baseline = median(b[3] for b in piece)
                lines.append(((max(0, x0 - .2 * size), max(0, y0 - .42 * size),
                               min(width, x1 + .2 * size),
                               min(height, max(y1 + .2 * size, baseline + .5 * size))), size))
    return sorted(lines, key=lambda line: (line[0][1], line[0][0]))


def read_outlines(rows, canvas, scale, lang, pool):
    """OCR nearby lines together, with layout size measured from the drawn glyphs."""
    blocks = []
    for box, size in rows:
        group = next((g for g in reversed(blocks[-12:]) if .78 < size / g[-1][1] < 1.28
                      and abs(g[-1][0][0] - box[0]) <= 1.5 * size
                      and -.25 * size <= box[1] - g[-1][0][3] <= 1.6 * size
                      and len(g) < 24), None)
        if group is None:
            group = []
            blocks.append(group)
        group.append((box, size))

    def read(group):
        x0, y0, x1, y1 = union([b for b, _ in group])
        size = median(s for _, s in group)
        crop = canvas.crop(tuple(round(v * scale) for v in (x0, y0, x1, y1)))
        mask = Image.new("1", crop.size)
        draw = ImageDraw.Draw(mask)
        for (a, b, c, d), _ in group:
            draw.rectangle(((a - x0) * scale, (b - y0) * scale,
                            (c - x0) * scale, (d - y0) * scale), fill=1)
        histogram = crop.histogram(mask)
        if sum(histogram[:110]) > sum(histogram) / 2:
            crop = ImageOps.invert(crop)
        crop = Image.composite(crop, Image.new("L", crop.size, 255), mask)
        factor = min(max(40 / (scale * size), .75), 4, (4_000_000 / max(1, crop.width * crop.height)) ** .5)
        crop = crop.resize((max(1, round(crop.width * factor)), max(1, round(crop.height * factor))), Image.LANCZOS)
        framed = Image.new("L", (crop.width + 24, crop.height + 24), 255)
        framed.paste(crop, (12, 12))
        found = ocr.recognise(framed, lang=lang, psm=7 if len(group) == 1 else 6)
        if found.conf < 62 or len(quality.comparison_key(found.text)) < 6:
            return None
        lines = []
        for line in found.lines:
            a, b, c, d = ((p - 12) / (scale * factor) for p in line.bbox)
            lines.append({"bbox": (max(x0, x0 + a), max(y0, y0 + b), min(x1, x0 + c), min(y1, y0 + d)),
                          "size_pt": round(size * 1.24, 2), "text": quality.normalize(line.text),
                          "raw_text": line.text, "font": None, "color": None})
        return {"id": "", "source": "outlined", "method": "ocr", "bbox": union([l["bbox"] for l in lines]),
                "size_pt": round(size * 1.24, 2), "confidence": round(found.conf / 100, 3),
                "raw_text": found.text, "text": "\n".join(l["text"] for l in lines), "lines": lines,
                "warnings": ["OUTLINED_TEXT"], "angle": 0, "ocr_confidence": round(found.conf, 1)}

    return [region for region in pool.map(read, blocks) if region]


def ink_grid(canvas):
    """A compact density map, independent of PDF object types."""
    width, height = canvas.size
    size = (max(1, round(GRID * width / max(width, height))), max(1, round(GRID * height / max(width, height))))
    ink = canvas.point(lambda v: 255 if v < 231 else 0)
    density = np.asarray(ink.resize(size, Image.Resampling.BOX))
    return ["".join("1" if cell >= 33 else "0" for cell in row) for row in density]
