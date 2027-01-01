"""Stage 2a: native text of one page as lines and blocks, in glyph order.

PDFium's text page re-sorts characters by x position, which scrambles the
zero-width matras that legacy Hindi fonts rely on. Characters are therefore
re-ordered by the content-stream order of the text object that drew them.
"""

import ctypes
import math
import re
from collections import Counter
from dataclasses import dataclass, field

import pypdfium2.raw as raw

from .geometry import Box, Geometry
from .layout import read_graphics

SPACE_GAP = 0.17  # fraction of the horizontal em, so condensed type keeps its spaces
RUN_GAP = 2.0  # justified spacing between consecutive glyphs
MERGE_GAP = 0.5  # between separately drawn pieces of one line; below a column gutter
# Fake bold and tight shadows. A half form is only ~0.09 em wide before the next
# stem, so anything larger would eat real letters.
DUPLICATE_OFFSET = 0.06


@dataclass
class Char:
    text: str
    font: str
    size: float
    color: str
    angle: int  # degrees, anticlockwise in the page view
    bbox: Box  # view coordinates
    u0: float  # pen position along the baseline
    u1: float  # u0 plus the advance width (ink boxes overlap in italic type)
    v: float  # baseline position across the baseline
    em: float  # font size along the baseline; below `size` for condensed type
    tag_order: int | None = None
    font_object: int | None = None


@dataclass
class Line:
    chars: list[Char]
    spaces: set[int]  # indexes of chars preceded by a word space

    def __post_init__(self):
        self.size = max(Counter(round(c.size, 1) for c in self.chars).most_common(1)[0][0], 0.1)
        self.angle = self.chars[0].angle
        self.v = self.chars[0].v
        self.u0 = min(c.u0 for c in self.chars)
        self.u1 = max(c.u1 for c in self.chars)
        self.bbox = union([c.bbox for c in self.chars])

    def runs(self) -> list[tuple[str, str]]:
        """(font, raw text) pieces in order, spaces included."""
        out: list[list[str]] = []
        for i, c in enumerate(self.chars):
            text = (" " if i in self.spaces else "") + c.text
            if out and out[-1][0] == c.font:
                out[-1][1] += text
            else:
                out.append([c.font, text])
        return [(f, t) for f, t in out]


@dataclass
class Block:
    lines: list[Line] = field(default_factory=list)

    @property
    def bbox(self) -> Box:
        return union([l.bbox for l in self.lines])

    @property
    def size(self) -> float:
        return Counter(l.size for l in self.lines for _ in l.chars).most_common(1)[0][0]


@dataclass
class PageText:
    blocks: list[Block]
    warnings: list[dict]


def union(boxes: list[Box]) -> Box:
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def clean_font(name: str) -> str:
    return re.sub(r"^[A-Z]{6}\+", "", name)


def _text_objects(page) -> dict[int, tuple[int, object]]:
    """address -> (content order, object), descending into form XObjects."""
    order: dict[int, tuple[int, object]] = {}
    counter = [0]

    def visit(obj):
        kind = raw.FPDFPageObj_GetType(obj)
        if kind == raw.FPDF_PAGEOBJ_TEXT:
            order[ctypes.addressof(obj.contents)] = (counter[0], obj)
        counter[0] += 1
        if kind == raw.FPDF_PAGEOBJ_FORM:
            for i in range(raw.FPDFFormObj_CountObjects(obj)):
                visit(raw.FPDFFormObj_GetObject(obj, i))

    for i in range(raw.FPDFPage_CountObjects(page)):
        visit(raw.FPDFPage_GetObject(page, i))
    return order


def _chars(page, textpage, geo: Geometry) -> tuple[list[Char], list[dict]]:
    tp, width_height = textpage.raw, geo.size
    order = _text_objects(page.raw)
    found: list[tuple[int, int, Char]] = []
    invisible = outside = 0
    used: set[int] = set()
    name = ctypes.create_string_buffer(256)
    flags = ctypes.c_int()
    x, y = ctypes.c_double(), ctypes.c_double()
    rgba = [ctypes.c_uint() for _ in range(4)]
    rect = raw.FS_RECTF()
    matrix = raw.FS_MATRIX()
    width = ctypes.c_float()
    tagged = _structure_order(page.raw)
    object_tags = {}

    for i in range(textpage.count_chars()):
        if raw.FPDFText_IsGenerated(tp, i):
            continue
        obj = raw.FPDFText_GetTextObject(tp, i)
        if not obj:
            continue
        address = ctypes.addressof(obj.contents)
        used.add(address)
        code = raw.FPDFText_GetUnicode(tp, i)
        if code in (0, 9, 10, 13):
            continue
        raw.FPDFText_GetFillColor(tp, i, *rgba)
        mode = raw.FPDFTextObj_GetTextRenderMode(obj)
        if mode == raw.FPDF_TEXTRENDERMODE_INVISIBLE or (mode == raw.FPDF_TEXTRENDERMODE_FILL and rgba[3].value == 0):
            invisible += 1
            continue
        raw.FPDFText_GetCharOrigin(tp, i, x, y)
        raw.FPDFText_GetLooseCharBox(tp, i, rect)
        raw.FPDFText_GetMatrix(tp, i, matrix)
        raw.FPDFText_GetFontInfo(tp, i, name, 256, flags)
        size = raw.FPDFText_GetFontSize(tp, i) * math.hypot(matrix.c, matrix.d)
        bbox = geo.view_rect(rect.left, rect.bottom, rect.right, rect.top)
        ox, oy = geo.to_view(x.value, y.value)
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        if not (0 <= cx <= width_height[0] and 0 <= cy <= width_height[1]):
            outside += 1
            continue
        angle = round(math.degrees(math.atan2(matrix.b, matrix.a)) - geo.rotation)
        angle = (angle + 180) % 360 - 180
        cos, sin = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        start = ox * cos - oy * sin
        font = raw.FPDFTextObj_GetFont(obj)
        known = raw.FPDFFont_GetGlyphWidth(font, code, raw.FPDFText_GetFontSize(tp, i), width)
        if known and width.value > 0:
            advance = width.value * math.hypot(matrix.a, matrix.b)
        else:
            # PDFium reports zero for some legacy half forms that do move the pen.
            # A matra drawn back over the previous letter really does not.
            along = [bx * cos - by * sin for bx in bbox[0::2] for by in bbox[1::2]]
            ahead, behind = max(along) - start, start - min(along)
            advance = ahead if ahead > behind else 0.0
        # PDFium reports a hyphen that ends a line as U+0002.
        if tagged and address not in object_tags:
            object_tags[address] = _object_order(obj, tagged)
        char = Char(
            "-" if code == 2 else chr(code), clean_font(name.value.decode("utf-8", "replace")), size,
            "#%02x%02x%02x" % tuple(c.value for c in rgba[:3]), angle, bbox,
            start, start + advance, ox * sin + oy * cos,
            raw.FPDFText_GetFontSize(tp, i) * math.hypot(matrix.a, matrix.b),
            object_tags.get(address),
            ctypes.addressof(font.contents) if font else None,
        )
        found.append((order.get(address, (1 << 30,))[0], i, char))

    found.sort(key=lambda f: (f[0], f[1]))
    chars, warnings = [], []

    # The same glyph drawn twice almost on top of itself (fake bold, shadows).
    grid: dict[tuple, list[Char]] = {}
    duplicates = 0
    for _, _, c in found:
        cell = max(c.size, 1.0)
        key = (c.text, round(c.u0 / cell), round(c.v / cell))
        near = (grid.get((c.text, key[1] + dx, key[2] + dy), []) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
        if c.text != " " and any(
            abs(o.u0 - c.u0) < DUPLICATE_OFFSET * c.size and abs(o.v - c.v) < DUPLICATE_OFFSET * c.size for group in near for o in group
        ):
            duplicates += 1
            continue
        grid.setdefault(key, []).append(c)
        chars.append(c)

    # PDFium itself leaves repeated text objects out of the text page.
    boxes = {_bounds(order[a][1]) for a in used if a in order}
    dropped = sum(1 for a, (_, o) in order.items() if a not in used and (box := _bounds(o)) and box in boxes)
    if duplicates or dropped:
        warnings.append({"code": "DUPLICATE_TEXT_LAYER", "chars": duplicates, "objects": dropped})
    if invisible:
        warnings.append({"code": "INVISIBLE_TEXT", "chars": invisible})
    if outside:
        warnings.append({"code": "TEXT_OUTSIDE_TRIM", "chars": outside})
    return chars, warnings


def _structure_order(page):
    tree = raw.FPDF_StructTree_GetForPage(page)
    if not tree:
        return {}
    order = {}

    def add(mcid):
        if mcid >= 0 and mcid not in order:
            order[mcid] = len(order)

    def visit(element, depth):
        if not element or depth > 32:
            return
        add(raw.FPDF_StructElement_GetMarkedContentID(element))
        for i in range(raw.FPDF_StructElement_CountChildren(element)):
            child = raw.FPDF_StructElement_GetChildAtIndex(element, i)
            if child:
                visit(child, depth + 1)
            elif hasattr(raw, "FPDF_StructElement_GetChildMarkedContentID"):
                add(raw.FPDF_StructElement_GetChildMarkedContentID(element, i))

    try:
        for i in range(raw.FPDF_StructTree_CountChildren(tree)):
            visit(raw.FPDF_StructTree_GetChildAtIndex(tree, i), 0)
    finally:
        raw.FPDF_StructTree_Close(tree)
    return order


def _object_order(obj, tags):
    marked = ctypes.c_int()
    for i in range(raw.FPDFPageObj_CountMarks(obj)):
        mark = raw.FPDFPageObj_GetMark(obj, i)
        if raw.FPDFPageObjMark_GetParamIntValue(mark, b"MCID", marked) and marked.value in tags:
            return tags[marked.value]
    return None


def _bounds(obj) -> tuple | None:
    c = [raw.c_float() for _ in range(4)]
    if not raw.FPDFPageObj_GetBounds(obj, *c):
        return None
    left, bottom, right, top = (v.value for v in c)
    if right - left < 0.5 or top - bottom < 0.5:
        return None
    return (round(left), round(bottom), round(right), round(top))


def group_lines(chars: list[Char], walls=()) -> list[Line]:
    """`chars` must be in content order. `walls`: drawn vertical rules as (y0, y1, x); no line crosses one."""

    def walled(left, right, c):
        return c.angle == 0 and any(left - 1 <= x <= right + 1 and y0 <= c.v - 0.3 * c.size <= y1 for y0, y1, x in walls)

    def large_initial(run, following):
        # Leave a large initial separate for layout to attach to the first line it spans.
        return following.angle == 0 and len(run) <= 4 and all(c.size >= 1.55 * following.size for c in run)

    # A space may stick out past a rule, so walls are looked for between visible characters.
    runs: list[list[Char]] = []
    run: list[Char] = []
    end = inked = 0.0
    for c in chars:
        if run:
            last = run[-1]
            size = min(c.size, last.size)  # a headline must not reach into the next column's body text
            reach = RUN_GAP if max(c.size, last.size) <= 1.5 * size else MERGE_GAP
            if (
                c.angle != last.angle
                or abs(c.v - last.v) > 0.3 * size
                or c.u0 - end > reach * size
                or (c.text.strip() and walled(inked, c.u0, c))
                or c.u0 < last.u0 - 1.5 * size
                or large_initial(run, c)
            ):
                runs.append(run)
                run = []
        if not run:
            end, inked = c.u1, c.u1 if c.text.strip() else c.u0
        else:
            end = max(end, c.u1)
            if c.text.strip():
                inked = max(inked, c.u1)
        run.append(c)
    if run:
        runs.append(run)

    # Join pieces of one baseline that were drawn separately (font or colour changes).
    runs.sort(key=lambda r: (r[0].angle, round(r[0].v, 1), min(c.u0 for c in r)))
    merged: list[list[Char]] = []
    for r in runs:
        start = min(c.u0 for c in r)
        for m in reversed(merged[-12:]):
            size = min(m[-1].size, r[0].size)
            gap = start - max(c.u1 for c in m)
            if large_initial(m, r[0]):
                continue
            if m[0].angle == r[0].angle and abs(m[0].v - r[0].v) <= 0.25 * size and -0.5 * size <= gap <= MERGE_GAP * size \
                    and not walled(max((c.u1 for c in m if c.text.strip()), default=start),
                                   min((c.u0 for c in r if c.text.strip()), default=start), r[0]):
                m.extend(r)
                break
        else:
            merged.append(list(r))

    lines = []
    for m in merged:
        kept: list[Char] = []
        spaces: set[int] = set()
        pending, end = False, None
        for c in m:
            if c.text.isspace() or c.text == "\xa0":
                pending = bool(kept)
                continue
            if kept and (pending or c.u0 - end > SPACE_GAP * c.em):
                spaces.add(len(kept))
            pending = False
            end = c.u1 if end is None else max(end, c.u1)
            kept.append(c)
        if kept:
            lines.append(Line(kept, spaces))
    return lines


def drop_shadow_lines(lines: list[Line]) -> tuple[list[Line], int]:
    """A whole line drawn a second time slightly offset (drop shadow, outline)."""
    kept: list[Line] = []
    by_text: dict[str, list[Line]] = {}
    dropped = 0
    for line in lines:
        text = "".join(c.text for c in line.chars)
        x0, y0, x1, y1 = line.bbox
        area = max((x1 - x0) * (y1 - y0), 1e-6)
        if any(
            max(min(x1, o.bbox[2]) - max(x0, o.bbox[0]), 0) * max(min(y1, o.bbox[3]) - max(y0, o.bbox[1]), 0) > 0.6 * area
            for o in by_text.get(text, [])
        ):
            dropped += len(line.chars)
            continue
        by_text.setdefault(text, []).append(line)
        kept.append(line)
    return kept, dropped


def group_blocks(lines: list[Line]) -> list[Block]:
    """Stack lines of similar size that sit under one another."""
    blocks: list[Block] = []
    for line in sorted(lines, key=lambda l: (l.angle, l.v, l.u0)):
        best = None
        for block in blocks:
            last = block.lines[-1]
            size = max(line.size, last.size)
            if last.angle != line.angle or size > 1.25 * min(line.size, last.size):
                continue
            overlap = min(line.u1, last.u1) - max(line.u0, last.u0)
            step = line.v - last.v
            if overlap > 0.3 * min(line.u1 - line.u0, last.u1 - last.u0) and 0.3 * size < step <= 1.9 * size:
                if best is None or overlap > best[0]:
                    best = (overlap, block)
        if best:
            best[1].lines.append(line)
        else:
            blocks.append(Block([line]))
    return sorted(blocks, key=lambda b: (b.bbox[1], b.bbox[0]))


def read_page(page, geo: Geometry) -> PageText:
    """Native text of a pypdfium2 page. Invisible, duplicate and off-trim text
    is left out and reported in `warnings`."""
    textpage = page.get_textpage()
    try:
        chars, warnings = _chars(page, textpage, geo)
    finally:
        textpage.close()
    lines, shadowed = drop_shadow_lines(group_lines(chars, read_graphics(page).rules_v))
    if shadowed:
        warnings.append({"code": "DUPLICATE_TEXT_LAYER", "chars": shadowed, "objects": 0})
    return PageText(group_blocks(lines), warnings)
