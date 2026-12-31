"""Page boxes, trim detection and the user-space -> page-view transform.

"View" coordinates are points in display orientation (page rotation applied),
origin at the top-left of the trim box, y downwards. Output boxes are view
coordinates divided by the view width/height, so they are in [0, 1].
"""

from dataclasses import dataclass

import pypdfium2.raw as raw

Box = tuple[float, float, float, float]  # user space: left, bottom, right, top


@dataclass(frozen=True)
class Geometry:
    media_box: Box
    crop_box: Box
    trim_box: Box
    trim_source: str  # "trimbox" | "cropmarks" | "cropbox"
    rotation: int  # 0, 90, 180, 270 clockwise

    @property
    def size(self) -> tuple[float, float]:
        l, b, r, t = self.trim_box
        return (t - b, r - l) if self.rotation % 180 else (r - l, t - b)

    def to_view(self, x: float, y: float, box: Box | None = None) -> tuple[float, float]:
        l, b, r, t = box or self.trim_box
        return {
            0: (x - l, t - y),
            90: (y - b, x - l),
            180: (r - x, y - b),
            270: (t - y, r - x),
        }[self.rotation]

    def view_rect(self, left: float, bottom: float, right: float, top: float, box: Box | None = None) -> Box:
        x0, y0 = self.to_view(left, bottom, box)
        x1, y1 = self.to_view(right, top, box)
        return (min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))

    @property
    def transform(self) -> list[float]:
        """[a,b,c,d,e,f]: u = a*x + c*y + e, v = b*x + d*y + f (normalized)."""
        w, h = self.size
        e, f = self.to_view(0, 0)
        ux, vx = self.to_view(1, 0)
        uy, vy = self.to_view(0, 1)
        return [round(n, 10) for n in ((ux - e) / w, (vx - f) / h, (uy - e) / w, (vy - f) / h, e / w, f / h)]

    def render_crop(self) -> Box:
        """pypdfium2 render(crop=...) margins that leave only the trim box."""
        x0, y0, x1, y1 = self.view_rect(*self.trim_box, box=self.crop_box)
        l, b, r, t = self.crop_box
        w, h = (t - b, r - l) if self.rotation % 180 else (r - l, t - b)
        return (max(x0, 0), max(h - y1, 0), max(w - x1, 0), max(y0, 0))


def _crop_marks(page, crop: Box) -> Box | None:
    """Trim box from crop marks: short hairlines in the margins that repeat at
    both ends of the sheet."""
    l, b, r, t = crop
    band = 80.0
    vertical, horizontal = [], []  # (x, y_centre), (y, x_centre)
    for i in range(raw.FPDFPage_CountObjects(page)):
        obj = raw.FPDFPage_GetObject(page, i)
        if raw.FPDFPageObj_GetType(obj) != raw.FPDF_PAGEOBJ_PATH:
            continue
        c = [raw.c_float() for _ in range(4)]
        if not raw.FPDFPageObj_GetBounds(obj, *c):
            continue
        x0, y0, x1, y1 = (v.value for v in c)
        w, h = x1 - x0, y1 - y0
        if w <= 1.5 and 4 <= h <= 60:
            vertical.append(((x0 + x1) / 2, (y0 + y1) / 2))
        elif h <= 1.5 and 4 <= w <= 60:
            horizontal.append(((y0 + y1) / 2, (x0 + x1) / 2))

    def pair(marks, lo, hi, across_lo, across_hi):
        near = [p for p, a in marks if a < across_lo + band]
        far = [p for p, a in marks if a > across_hi - band]
        both = [p for p in near if any(abs(p - q) < 0.75 for q in far) and lo + 2 < p < hi - 2]
        first = [p for p in both if p < lo + band]
        last = [p for p in both if p > hi - band]
        return (max(first), min(last)) if first and last else None

    xs = pair(vertical, l, r, b, t)
    ys = pair(horizontal, b, t, l, r)
    return (xs[0], ys[0], xs[1], ys[1]) if xs and ys else None


SLIVER_PT = 12  # a side this short is a strip of a cut-up picture, not a photo
TOUCH_PT = 0.5
TILE_SHARE = 0.02  # of the page: an image smaller than this may be a piece of a larger one


def join_tiles(boxes: list, small: float) -> list:
    """A picture exported as many pieces counts as one. Pieces of area below `small` that touch are
    joined if the group holds a sliver and fills half of the rectangle around it, so photos standing
    side by side and thin frames stay as they are. Boxes are (x0, y0, x1, y1)."""
    def area(b):
        return (b[2] - b[0]) * (b[3] - b[1])

    order = sorted((i for i, b in enumerate(boxes) if area(b) < small), key=lambda i: boxes[i][1])
    parent = {i: i for i in order}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for k, i in enumerate(order):
        a = boxes[i]
        for j in order[k + 1:]:
            b = boxes[j]
            if b[1] > a[3] + TOUCH_PT:
                break
            if min(a[2], b[2]) - max(a[0], b[0]) >= -TOUCH_PT:
                parent[find(i)] = find(j)
    groups: dict[int, list] = {}
    for i in order:
        groups.setdefault(find(i), []).append(i)

    joined, gone = [], set()
    for members in groups.values():
        pieces = [boxes[i] for i in members]
        x0, y0, x1, y1 = zip(*pieces)
        around = (min(x0), min(y0), max(x1), max(y1))
        if len(pieces) > 1 and any(min(b[2] - b[0], b[3] - b[1]) < SLIVER_PT for b in pieces) \
                and 2 * sum(map(area, pieces)) >= area(around):
            joined.append(around)
            gone.update(members)
    return [b for i, b in enumerate(boxes) if i not in gone] + joined


def page_geometry(page) -> Geometry:
    """`page` is a pypdfium2 PdfPage."""
    media = tuple(page.get_mediabox())
    crop = tuple(page.get_cropbox())
    trim = tuple(page.get_trimbox())
    # What is displayed never reaches past the media box, whatever the crop box says.
    crop = (max(crop[0], media[0]), max(crop[1], media[1]), min(crop[2], media[2]), min(crop[3], media[3]))
    source = "trimbox"
    if all(abs(a - b) < 1 for a, b in zip(trim, crop)):
        marks = _crop_marks(page.raw, crop)
        trim, source = (marks, "cropmarks") if marks else (crop, "cropbox")
    # A trim box larger than what is displayed is clipped to it.
    trim = (max(trim[0], crop[0]), max(trim[1], crop[1]), min(trim[2], crop[2]), min(trim[3], crop[3]))
    if trim[2] <= trim[0] or trim[3] <= trim[1]:
        trim, source = crop, "cropbox"
    return Geometry(media, crop, trim, source, page.get_rotation())
