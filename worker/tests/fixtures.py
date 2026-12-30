"""Synthetic PDFs with invented content. Noto Sans Devanagari is SIL OFL 1.1."""

from functools import lru_cache

import pypdfium2 as pdfium
from fontTools.ttLib import TTFont as FtFont
from fontTools.ttLib.tables._c_m_a_p import cmap_format_4
from PIL import Image
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

NOTO = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"
W, H = 400, 600

# Words whose glyph order equals their Unicode order: no shaping needed.
UNICODE_LINES = ["नया बाजार आज खुला", "पानी की नई लाइन", "नगर में सफाई पर जोर", "बाग में लगाए आम के पेड"]

# Latin code -> Devanagari glyph, the way a legacy font is encoded.
LEGACY_CODES = {
    "d": "क", "e": "म", "k": "ा", "u": "न", "m": "उ", "j": "र", "l": "स", "i": "प", "r": "त", "t": "ज",
    "c": "ब", "x": "ग", "g": "ह", "o": "व", "y": "ल", "n": "द", "h": "ी", "s": "े", "f": "ि",
    "q": "ु", "v": "अ", "p": "च", "a": "ं",
}
LEGACY_LINES = ["uxj es dke tkjh", "uke ij edku cuk", "fnu es ikuh feyk", "jkr dks ugh tkuk"]
LEGACY_UNICODE = ["नगर मे काम जारी", "नाम पर मकान बना", "दिन मे पानी मिला", "रात को नही जाना"]


@lru_cache
def unicode_font() -> str:
    pdfmetrics.registerFont(TTFont("Noto", NOTO))
    return "Noto"


@lru_cache
def legacy_font(name: str, directory: str) -> str:
    """A copy of Noto whose only characters are Latin codes showing Hindi glyphs."""
    font = FtFont(NOTO)
    source = font.getBestCmap()
    table = cmap_format_4(4)
    table.platformID, table.platEncID, table.language = 3, 1, 0
    table.cmap = {ord(code): source[ord(shown)] for code, shown in LEGACY_CODES.items()}
    table.cmap[32] = source[32]
    font["cmap"].tables = [table]
    for record in font["name"].names:
        if record.nameID in (1, 4, 6):
            record.string = name
    path = f"{directory}/{name}.ttf"
    font.save(path)
    pdfmetrics.registerFont(TTFont(name, path))
    return name


def draw_lines(canvas, lines, font, *, x=40, y=520, size=20, leading=34):
    canvas.setFont(font, size)
    for i, line in enumerate(lines):
        canvas.drawString(x, y - i * leading, line)


def pdf(path, *pages, size=(W, H), **options):
    """Each page is a function taking the canvas."""
    canvas = Canvas(str(path), pagesize=size, invariant=1, **options)
    for page in pages:
        page(canvas)
        canvas.showPage()
    canvas.save()
    return str(path)


def unicode_page(lines=UNICODE_LINES):
    return lambda c: draw_lines(c, lines, unicode_font())


def image_of(path, scale=4.0) -> Image.Image:
    return pdfium.PdfDocument(path)[0].render(scale=scale, grayscale=True).to_pil().convert("L")


def scanned_pdf(path, source, *, angle=0.0):
    """A page that is only a picture of `source`, optionally turned anticlockwise."""
    img = image_of(source).rotate(angle, expand=True, fillcolor=255)
    picture = str(path) + ".png"
    img.save(picture)
    w, h = img.width / 4, img.height / 4
    return pdf(path, lambda c: c.drawImage(picture, 0, 0, w, h), size=(w, h))
