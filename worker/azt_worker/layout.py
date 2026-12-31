"""One page -> stories, ads, notices and furniture.

Works from what is on the page (type size, colour, ruled lines, boxes, pictures,
a few newspaper words). No page template, column count or fixed position.
Every text region ends up in exactly one item.
"""

import ctypes
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

import pypdfium2.raw as raw

from .geometry import TILE_SHARE, join_tiles, page_geometry

# Sizes are relative to the page's running-text size.
HEADLINE = 1.45
DECK = 1.15

DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

SIGNALS = {name: re.compile(pattern, re.IGNORECASE) for name, pattern in {
    "phone": r"(?<!\d)(?:\d[ -]?){9}\d(?!\d)",
    "price": r"₹\s*\d|(?<!\w)(?:रु\.|rs\.)\s*\d|\d+\s*%\s*(?:off|छूट)",
    "web": r"www\.|\.com\b|\w@\w+\.",
    "contact": r"सम्पर्क|संपर्क करें|\bcontact\b|\bmob\b|\bmobile\b|\bph\.|\bphone\b|मो\.\s*\d",
    "trade": r"\bpvt\b|\bltd\b|\bregd\b|निवेदक|सौजन्य से|डायरेक्टर|प्रोपराइटर|\bdealers?\b|\bsale\b|\boffers?\b|ऑफर|\bbooking\b",
    "greeting": r"हार्दिक\s*(?:शुभकामना|बधाई)|की\s+(?:हार्दिक\s+)?शुभकामनाएं|\bhappy\s",
}.items()}
NOTICE = re.compile(r"(?:आम|सार्वजनिक)\s*सूचना|(?:^|\n)\s*सूचना\b|निविदा|शोक\s*(?:संदेश|सभा)|उठावनी")
TEASER = re.compile(r"(?:शेष|और|बाकी|पूरी)\s*ख़?बर|(?:देखें|पढ़ें)\s*(?:पृष्ठ|पेज)")
AD_HEADER = re.compile(r"विज्ञापन|\badvertisement\b", re.IGNORECASE)
# What a newspaper prints under its name on page 1.
MASTHEAD = re.compile(r"\bR\.?N\.?I\.?\s*No|date of publication|postal regd|(?:वर्ष|अंक)\s*:\s*\d", re.IGNORECASE)
BYLINE_WORDS = re.compile(r"संवाददाता|ब्यूरो|रिपोर्टर|प्रतिनिधि")

_PAGE_NO = r"(?:पृष्ठ|पेज)\s*(?:संख्या|सं\.|नं\.|न\.|नंबर)?\s*[-:–]?\s*(\d{1,3})"
JUMP_TO = re.compile(r"(?:शेष|बाकी)(?:\s*(?:भाग|ख़?बर))?\s*" + _PAGE_NO + r"\s*पर")
JUMP_FROM = re.compile(_PAGE_NO + r"\s*(?:से\s*आगे|का\s*शेष)")


# -------------------------------------------------------------- drawn graphics

@dataclass
class Graphics:
    """In points, as the page is shown."""

    rules_h: list  # (x0, x1, y)
    rules_v: list  # (y0, y1, x)
    boxes: list    # (x0, y0, x1, y1), framed or filled
    pictures: list


def read_graphics(page) -> Graphics:
    """`page` is a pypdfium2 PdfPage."""
    geo = page_geometry(page)
    width, height = geo.size
    found = Graphics([], [], [], [])
    images = []
    for obj in page.get_objects(filter=[raw.FPDF_PAGEOBJ_PATH, raw.FPDF_PAGEOBJ_IMAGE], max_depth=1):
        x0, y0, x1, y1 = geo.view_rect(*obj.get_bounds())
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, width), min(y1, height)
        w, h = x1 - x0, y1 - y0
        if w <= 0 and h <= 0:
            continue
        if obj.type == raw.FPDF_PAGEOBJ_IMAGE:
            if w > 0 and h > 0:
                images.append((x0, y0, x1, y1))
        elif h <= 4 and w >= 40:
            found.rules_h.append((x0, x1, (y0 + y1) / 2))
        elif w <= 4 and h >= 40:
            found.rules_v.append((y0, y1, (x0 + x1) / 2))
        elif w >= 40 and h >= 25 and w * h <= 0.8 * width * height and _visible(obj.raw):
            found.boxes.append((x0, y0, x1, y1))
    found.pictures = [b for b in join_tiles(images, TILE_SHARE * width * height)
                      if _area(b) >= 0.003 * width * height]
    return found


def _visible(obj) -> bool:
    """A stroked outline or a fill that is not white."""
    mode, stroke = ctypes.c_int(), ctypes.c_int()
    if not raw.FPDFPath_GetDrawMode(obj, mode, stroke):
        return False
    if stroke.value:
        return True
    rgba = [ctypes.c_uint() for _ in range(4)]
    raw.FPDFPageObj_GetFillColor(obj, *rgba)
    return bool(mode.value) and rgba[3].value > 0 and sum(c.value for c in rgba[:3]) < 740


# ----------------------------------------------------------------------- units

@dataclass(eq=False)
class Unit:
    """Consecutive lines of one region that share size and colour."""

    lines: list  # dicts: box, text, size, color
    source: str  # TEXT | OCR
    confidence: float
    angle: int
    pictured: bool = False  # read off a picture that sits on a page with its own text

    def __post_init__(self):
        self.box = union([l["box"] for l in self.lines])
        self.size = max(l["size"] for l in self.lines)
        self.color = Counter(l["color"] for l in self.lines).most_common(1)[0][0]
        self.text = "\n".join(l["text"] for l in self.lines)


def union(boxes):
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def _across(a, b) -> float:
    """Shared width of two boxes."""
    return min(a[2], b[2]) - max(a[0], b[0])


def _down(a, b) -> float:
    return min(a[3], b[3]) - max(a[1], b[1])


def _area(box) -> float:
    return (box[2] - box[0]) * (box[3] - box[1])


def _inside(box, container) -> bool:
    x, y = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    return container[0] <= x <= container[2] and container[1] <= y <= container[3]


def _letters(text: str) -> int:
    return sum(c.isalpha() for c in text)


def split_units(regions, width, height, rules_h, scanned=False) -> list[Unit]:
    """`scanned`: the page has no text of its own, so what was read off images is its text."""
    units = []
    for region in regions:
        run: list = []

        def close():
            if run:
                source = "OCR" if region["method"] == "ocr" else "TEXT"
                units.append(Unit(list(run), source, region["confidence"], region.get("angle", 0),
                                  region.get("source") == "image" and not scanned))
                run.clear()

        for line in region["lines"]:
            if not line["text"].strip():
                continue
            x0, y0, x1, y1 = line["bbox"]
            box = (x0 * width, y0 * height, x1 * width, y1 * height)
            item = {"box": box, "text": line["text"], "size": line["size_pt"] or (box[3] - box[1]),
                    "color": line["color"]}
            if run:
                last = run[-1]
                ratio = item["size"] / max(last["size"], 0.1)
                ruled = any(last["box"][3] - 1 < y < box[1] + 1 and min(x1r, box[2]) - max(x0r, box[0]) > 0.5 * (box[2] - box[0])
                            for x0r, x1r, y in rules_h)
                # Colour alone only splits off short lines (bylines, subheads), not a coloured word in prose.
                recolour = item["color"] != last["color"] and min(len(item["text"]), len(last["text"])) <= 40
                if ruled or recolour or not 0.87 < ratio < 1.15:
                    close()
            run.append(item)
        close()
    return units


def body_size(units) -> float:
    """The size most running text is set in."""
    sizes: Counter = Counter()
    for u in units:
        for line in u.lines:
            if len(line["text"]) >= 25:
                sizes[round(line["size"] * 2) / 2] += len(line["text"])
    if not sizes:
        return 10.0
    return max(sizes.most_common(1)[0][0], 4.0)


def is_prose(units, body) -> bool:
    """Running sentences at text size, as in a news report and unlike most ads."""
    text = "".join(u.text for u in units if u.size <= 1.25 * body)
    return len(text) >= 150 and len(re.findall(r"।|\. ", text)) >= 2


def signals(units) -> set[str]:
    text = "\n".join(u.text for u in units).translate(DIGITS)
    return {name for name, pattern in SIGNALS.items() if pattern.search(text)}


# ------------------------------------------------------------- reading order

def reading_order(items, box_of=lambda i: i.box) -> list:
    """Recursive cut: columns left to right, otherwise bands top to bottom."""
    if len(items) <= 1:
        return list(items)
    for lo, hi in ((0, 2), (1, 3)):
        ordered = sorted(items, key=lambda i: box_of(i)[lo])
        reach = box_of(ordered[0])[hi]
        for n in range(1, len(ordered)):
            if box_of(ordered[n])[lo] >= reach - 0.5:
                return reading_order(ordered[:n], box_of) + reading_order(ordered[n:], box_of)
            reach = max(reach, box_of(ordered[n])[hi])
    return sorted(items, key=lambda i: (box_of(i)[1], box_of(i)[0]))


def paragraphs(lines) -> str:
    """Join wrapped lines; a blank line separates paragraphs. No word is changed."""
    left = min(l["box"][0] for l in lines)
    right = max(l["box"][2] for l in lines)
    out = lines[0]["text"]
    for before, line in zip(lines, lines[1:]):
        size = line["size"]
        indented = line["box"][0] > left + 0.7 * size
        ended = before["text"].endswith(("।", "!", "?", ".", "”", '"')) and before["box"][2] < right - 2.5 * size
        if indented or ended:
            out += "\n\n" + line["text"]
        elif out.endswith("-"):
            out += line["text"]
        else:
            out += " " + line["text"]
    return out


# ------------------------------------------------------------------ the page

class _Group:
    def __init__(self, unit):
        self.heads = [unit]
        self.members: list[Unit] = []
        self.pictures: list = []
        self.captions: list[Unit] = []
        self.doubt = False

    @property
    def box(self):
        return union([u.box for u in self.heads])

    @property
    def size(self):
        return max(u.size for u in self.heads)


def _wording(text: str) -> str:
    """Letters and vowel signs only, to compare a line across pages."""
    return "".join(c for c in text if unicodedata.category(c)[0] in "LM")


def banners(layouts: list[dict]) -> set[str]:
    """A long headline set word for word on three or more pages is the issue's own banner, not a
    story's. Two pages is what a continued story does."""
    seen: dict[str, set] = {}
    for layout in layouts:
        for item in layout["items"]:
            for block in item["blocks"]:
                if block["role"] == "HEADLINE" and len(words := _wording(block["text"])) >= 20:
                    seen.setdefault(words, set()).add(layout["page"])
    return {words for words, pages in seen.items() if len(pages) >= 3}


def analyse_page(result: dict, graphics: Graphics, repeated: frozenset | set = frozenset()) -> dict:
    """`result` is the extractor's azt.page/1 JSON for the same page, `repeated` the issue's `banners`."""
    number = result["page"]
    width, height = result["geometry"]["width_pt"], result["geometry"]["height_pt"]
    area = width * height
    scanned = any(w["code"] == "NO_NATIVE_TEXT" for w in result.get("warnings", []))
    units = split_units(result["regions"], width, height, graphics.rules_h, scanned)
    body = body_size(units)
    items: list[dict] = []
    free = list(units)
    shots: dict[tuple, list[Unit]] = {}  # picture -> text read off it; it travels with the picture

    def take(chosen):
        for u in chosen:
            free.remove(u)

    def emit(kind, *, heads=(), members=(), captions=(), pictures=(), byline=None, excluded=None, flags=()):
        items.append(_item(number, width, height, body, kind, list(heads), list(members), list(captions),
                           {p: shots.get(p, []) for p in pictures}, byline, excluded, list(flags)))

    # Running head and foot: above the first wide rule near the top, below the last near the bottom.
    wide = [y for x0, x1, y in graphics.rules_h if x1 - x0 >= 0.8 * width]
    tops = [y for y in wide if y < (0.22 if number == 1 else 0.12) * height]
    top = (max(tops) if number == 1 else min(tops)) if tops else 0.05 * height
    if number == 1:
        top = max([top] + [u.box[3] for u in free if u.box[3] <= 0.3 * height and MASTHEAD.search(u.text)])
    header = [u for u in free if u.box[3] <= top + 3]
    footer = [u for u in free if u.box[1] >= 0.965 * height]
    ad_page = any(AD_HEADER.search(u.text) for u in header)
    for reason, part in (("MASTHEAD" if number == 1 else "FOLIO", header), ("FOLIO", footer)):
        if part:
            take(part)
            emit("UNCERTAIN", members=part, excluded=reason)

    for u in [u for u in free if _wording(u.text) in repeated]:
        take([u])
        emit("UNCERTAIN", members=[u], excluded="BANNER")

    for u in [u for u in free if len(u.text) <= 160 and TEASER.search(u.text) and not JUMP_TO.search(u.text.translate(DIGITS))]:
        take([u])
        emit("UNCERTAIN", members=[u], excluded="TEASER")

    pictures = [p for p in graphics.pictures if not (p[3] <= top + 3 or p[1] >= 0.965 * height)]

    for u in [u for u in free if u.pictured]:
        holders = [p for p in pictures if _inside(u.box, p)]
        if holders:
            take([u])
            shots.setdefault(min(holders, key=_area), []).append(u)

    # Boxes and pictures that hold an advertisement or a notice.
    blocks = []
    for box in sorted(graphics.boxes + pictures, key=_area, reverse=True):
        if not 0.015 * area <= _area(box) <= 0.75 * area:
            continue
        inside = [u for u in free if _inside(u.box, box)]
        held = [p for p in pictures if p == box or _inside(p, box)]
        text = inside + [u for p in held for u in shots.get(p, [])]
        if not text or is_prose([u for u in inside if not u.pictured], body):
            continue
        found = signals(text)
        notice = any(NOTICE.search(u.text) for u in text)
        # A framed panel with its own photo and lettering (a greeting, a sponsor box) stays in one piece.
        panel = len(inside) >= 2 and box not in pictures and held and _area(box) >= 0.025 * area
        # Words read off a lone picture need two signs: a news photo may show a banner.
        if not (ad_page or notice or panel or len(found) >= (1 if inside else 2)):
            continue
        take(inside)
        pictures = [p for p in pictures if p not in held]
        blocks.append(box)
        kind = "AD" if ad_page else "NOTICE" if notice else "AD" if len(found) >= 2 else "UNCERTAIN"
        emit(kind, members=inside, pictures=held, flags=["AD_PAGE"] if ad_page else [])

    def followed_by_prose(u):
        return any(o is not u and o.size <= 1.25 * body and len(o.text) > 60
                   and 0 <= o.box[1] - u.box[3] + 2 <= 3 * body + 2 and _across(o.box, u.box) > 0 for o in units)

    # Captions sit right under (or at the foot of) a picture, no wider than it.
    captions: dict[Unit, tuple] = {}
    for u in free:
        if u.pictured or len(u.lines) > 2 or len(u.text) > 90 or followed_by_prose(u):
            continue
        # One line may name the people in two pictures standing side by side.
        above = [p for p in pictures if u.box[0] - u.size <= (p[0] + p[2]) / 2 <= u.box[2] + u.size
                 and -1.5 * u.size <= u.box[1] - p[3] <= 1.2 * u.size + 4]
        if above and u.box[2] - u.box[0] <= 1.15 * (union(above)[2] - union(above)[0]):
            captions[u] = above[0]
    free = [u for u in free if u not in captions]

    # Headlines, with the pieces of a two-part headline joined.
    groups: list[_Group] = []
    heads = [u for u in free if u.size >= HEADLINE * body and _letters(u.text) >= 4 and u.angle == 0
             and not u.pictured]

    def ruled(y0, y1, box):
        """A drawn line between two heights that runs across most of `box`."""
        return any(y0 - 2 < y < y1 + 2 and min(x1, box[2]) - max(x0, box[0]) >= 0.6 * (box[2] - box[0])
                   for x0, x1, y in graphics.rules_h)

    # A drawn box holding both a headline and running text is a story of its own: nothing crosses its edge.
    frames = [b for b in graphics.boxes + pictures
              if 0.02 * area <= _area(b) <= 0.75 * area and any(_inside(h.box, b) for h in heads)
              and any(_inside(u.box, b) and not u.pictured and u.size <= 1.25 * body and len(u.text) > 60 for u in units)]

    def walled(a, b):
        return any(_inside(a, f) != _inside(b, f) for f in frames)

    for u in sorted(heads, key=lambda u: (u.box[1], u.box[0])):
        take([u])
        home = None
        for g in groups:
            gap = u.box[1] - g.box[3]
            narrow = min(u.box[2] - u.box[0], g.box[2] - g.box[0])
            if _across(g.box, u.box) >= 0.4 * narrow and -g.size <= gap <= 0.8 * max(g.size, u.size) \
                    and not ruled(g.box[3], u.box[1], u.box) and not walled(g.box, u.box):
                home = g
                break
        if home:
            home.heads.append(u)
        else:
            groups.append(_Group(u))

    def owner(box, size):
        """The nearest headline above with no ruled line or advertisement between."""
        best = None
        for g in groups:
            if g.box[3] > box[1] + max(0.5 * size, 4) or _across(g.box, box) < 0.5 * (box[2] - box[0]):
                continue
            if ruled(g.box[3], box[1], box) or walled(g.box, box):
                continue
            if any(g.box[3] <= b[1] and b[3] <= box[1] and _across(b, box) > 0.6 * (box[2] - box[0]) for b in blocks + frames):
                continue
            if best is None or g.box[3] > best.box[3]:
                best = g
        return best

    # A headline with no text of its own takes a smaller "headline" below it (kicker, pull quote) as a deck.
    for g in sorted(groups, key=lambda g: g.box[1], reverse=True):
        above = owner(g.box, g.size)
        if above and above is not g and g.size <= 0.8 * above.size:
            own_text = any(owner(u.box, u.size) is above and u.box[1] < g.box[1] and len(u.text) > 60 for u in free)
            if not own_text:
                above.members += g.heads  # not into heads: the group's box must stay that of the headline
                groups.remove(g)

    leftover = []
    for u in free:
        g = owner(u.box, u.size)
        (g.members if g else leftover).append(u)
    loose_pictures = []
    for p in pictures:
        g = owner(p, body)
        (g.pictures if g else loose_pictures).append(p)

    # A column that starts beside its story rather than under the headline.
    def neighbour(box):
        best = None
        for g in groups:
            for other in [u.box for u in g.heads + g.members] + g.pictures:
                gap = box[0] - other[2]
                if -2 <= gap <= 4 * body and _down(other, box) > 0 \
                        and not any(other[2] - 1 <= x <= box[0] + 1 and min(y1, box[3]) > max(y0, box[1])
                                    for y0, y1, x in graphics.rules_v):
                    if best is None or gap < best[0]:
                        best = (gap, g)
        return best and best[1]

    for u in list(leftover):
        g = neighbour(u.box) if u.size <= 1.25 * body else None
        if g:
            g.members.append(u)
            g.doubt = True
            leftover.remove(u)

    for u, p in captions.items():
        g = next((g for g in groups if p in g.pictures), None)
        if g:
            g.captions.append(u)
        else:
            leftover.append(u)

    for g in groups:
        everything = g.heads + g.members + g.captions
        found = signals(everything)
        prose = is_prose(g.members, body)
        byline = _byline(g, body)
        flags = ["ASSIGNED_BY_NEIGHBOUR"] if g.doubt else []
        if ad_page:
            kind, flags = "AD", ["AD_PAGE"]
        elif prose and not found:
            kind = "STORY"
        elif prose and byline and len(found) == 1:
            kind, flags = "STORY", flags + ["MIXED_SIGNALS"]
        elif not prose and len(found) >= 2:
            kind = "AD"
        elif not prose and any(NOTICE.search(u.text) for u in everything):
            kind = "NOTICE"
        else:
            kind = "UNCERTAIN"
            flags.append("MIXED_SIGNALS" if found else "LITTLE_TEXT")
        emit(kind, heads=g.heads, members=g.members, captions=g.captions, pictures=g.pictures,
             byline=byline, flags=flags)

    # What is left has no headline above it: keep neighbours together.
    clusters: list[list[Unit]] = []
    for u in sorted(leftover, key=lambda u: (u.box[1], u.box[0])):
        near = [c for c in clusters if any(_across(o.box, u.box) > -body and _down(o.box, u.box) > -2 * body for o in c)]
        merged = [u] + [o for c in near for o in c]
        clusters = [c for c in clusters if c not in near] + [merged]
    for cluster in clusters:
        found = signals(cluster)
        if ad_page:
            emit("AD", members=cluster, flags=["AD_PAGE"])
        elif len(found) >= 2 and not is_prose(cluster, body):
            emit("AD", members=cluster)
        elif len(found) == 0 and any(NOTICE.search(u.text) for u in cluster):
            emit("NOTICE", members=cluster)
        else:
            emit("UNCERTAIN", members=cluster, flags=["UNRESOLVED_REGION"])

    for p in loose_pictures:
        if p in shots or _area(p) >= 0.02 * area:
            emit("AD" if ad_page else "UNCERTAIN", pictures=[p], flags=["IMAGE_ONLY"])

    # Outlined lettering, or art cut into small tiles: nothing was read, but the page is not empty.
    if all(i["excluded"] for i in items):
        emit("AD" if ad_page else "UNCERTAIN", pictures=[(0, top, width, 0.965 * height)], flags=["NOTHING_READ"])

    items = reading_order(items, lambda i: i["_box"])
    for item in items:
        del item["_box"]
    return {"page": number, "body_pt": body, "items": items}


def _byline(group, body):
    """A short line under the headline, set apart by colour or by saying who reports.
    A coloured line with text above it in its column is a subheading."""
    prose = [u for u in group.members if u.size <= 1.25 * body and len(u.text) > 60]
    if not prose:
        return None
    ink = Counter(u.color for u in prose).most_common(1)[0][0]
    for u in sorted(group.members, key=lambda u: u.box[1]):
        if len(u.lines) == 1 and len(u.text) <= 40 and len(u.text.split()) <= 5 and u.size <= HEADLINE * body \
                and _letters(u.text) >= 3 and not u.text.endswith("।") \
                and (u.color != ink or BYLINE_WORDS.search(u.text)) \
                and not any(p.box[3] <= u.box[1] + 1 and _across(p.box, u.box) > 0 for p in prose) \
                and any(0 <= p.box[1] - u.box[3] + 3 <= 4 * body and _across(p.box, u.box) > 0 for p in prose):
            return u
    return None


def _item(number, width, height, body, kind, heads, members, captions, pictures, byline, excluded, flags):
    def bbox(b):
        return [round(min(max(v / d, 0.0), 1.0), 5) for v, d in zip(b, (width, height, width, height))]

    def block(role, box, text="", source="TEXT", confidence=None):
        return {"page": number, "role": role, "bbox": bbox(box), "text": text, "source": source,
                "confidence": confidence}

    heads = sorted(heads, key=lambda u: (u.box[1], u.box[0]))
    biggest = max((u.size for u in heads), default=0)
    main = [u for u in heads if u.size >= 0.85 * biggest]
    out = [block("HEADLINE" if u in main else "DECK", u.box, " ".join(u.text.split("\n")), u.source, u.confidence)
           for u in heads]
    title = " ".join(" ".join(u.text.split("\n")) for u in main) or None
    if byline:
        out.append(block("BYLINE", byline.box, byline.text, byline.source, byline.confidence))

    content = [("unit", u.box, u) for u in members if u is not byline]
    content += [("picture", p, None) for p in pictures] + [("caption", u.box, u) for u in captions]
    first_prose = min((u.box[1] for u in members if u.size <= 1.25 * body and len(u.text) > 60), default=None)
    for what, box, u in reading_order(content, lambda c: c[1]):
        if what == "picture":
            read = sorted(pictures[box], key=lambda u: (u.box[1], u.box[0]))
            out.append(block("IMAGE", box, "\n".join(u.text for u in read), "OCR" if read else "TEXT",
                             sum(u.confidence for u in read) / len(read) if read else None))
        elif what == "caption":
            out.append(block("CAPTION", box, " ".join(u.text.split("\n")), u.source, u.confidence))
        else:
            deck = bool(title) and u.size >= DECK * body and first_prose is not None and box[3] <= first_prose + 2
            text = " ".join(u.text.split("\n")) if deck else paragraphs(u.lines)
            out.append(block("DECK" if deck else "BODY", box, text, u.source, u.confidence))

    boxes = [u.box for u in heads + members + captions] + list(pictures)
    sure = [b["confidence"] for b in out if b["confidence"] is not None and b["role"] != "IMAGE"]
    confidence = {"STORY": 0.85, "AD": 0.8, "NOTICE": 0.6}.get(kind, 0.3)
    confidence -= 0.3 * ("ASSIGNED_BY_NEIGHBOUR" in flags) + 0.15 * ("MIXED_SIGNALS" in flags)
    if sure:
        confidence = min(confidence, sum(sure) / len(sure))
    jumps = "\n".join(b["text"] for b in out).translate(DIGITS)
    to, frm = JUMP_TO.search(jumps), JUMP_FROM.search(jumps)
    return {
        "_box": union(boxes), "kind": kind, "excluded": excluded,
        "title": title, "byline": byline.text if byline else None,
        "confidence": round(max(confidence, 0.05), 3), "flags": [{"code": f, "page": number} for f in flags],
        "blocks": out,
        "jump_to": int(to.group(1)) if to else None, "jump_from": int(frm.group(1)) if frm else None,
    }
