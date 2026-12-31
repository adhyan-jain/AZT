"""Reproduce production layout failures with generated, invented pages."""

from difflib import SequenceMatcher
from pathlib import Path

from PIL import Image
from PIL.ImageDraw import Draw
from reportlab.lib.utils import ImageReader
from fontTools.pens.reportLabPen import ReportLabPen
from fontTools.ttLib import TTFont
import uharfbuzz as hb

from azt_worker.extract import extract_page
from azt_worker.geometry import page_geometry
from azt_worker.ink import outline_rows
from azt_worker.layout import analyse_page, read_graphics
from azt_worker.pdf import open_pdf

from fixtures import NOTO, draw_lines, pdf, unicode_font

WIDTH, HEIGHT = 600, 900
BODY = [
    "The town opened a new public park on Monday.",
    "Residents planted trees around the walking paths.",
    "The council will care for the park all year.",
]
HINDI = [
    "नगर में सफाई का काम पूरा हुआ और लोग बाग में आए।",
    "नगर के लोग बाग में आए और आम के पेड लगाए।",
    "बाग में नए पेड लगाए गए और लोग घर गए।",
]
TITLE = "नया बाजार आज खुला"


def run(tmp_path, draw):
    path = pdf(tmp_path / "issue.pdf", draw, size=(WIDTH, HEIGHT))
    result = extract_page(path, 1)
    with open_pdf(path) as document:
        items = analyse_page(result, read_graphics(document[0]))["items"]
    return result, [item for item in items if not item["excluded"]], items


def line(canvas, text, x, y, size):
    draw_lines(canvas, [text], "Helvetica" if text.isascii() else unicode_font(), x=x, y=HEIGHT - y, size=size)


def prose(canvas, x, y):
    for index, text in enumerate(BODY * 2):
        line(canvas, text, x, y + index * 14, 10)


def picture(canvas, x, y, width=70, height=84, pixels=144):
    image = Image.new("RGB", (pixels, pixels), "#4f7891")
    draw = Draw(image)
    draw.ellipse((pixels / 4, 4, 3 * pixels / 4, pixels * .65), fill="#bc875f")
    draw.ellipse((0, pixels * .65, pixels, pixels * 1.4), fill="#293f59")
    canvas.drawImage(ImageReader(image), x, HEIGHT - y - height, width, height)


def framed(canvas, x, y, width, height):
    canvas.rect(x, HEIGHT - y - height, width, height)


class OutlinePen(ReportLabPen):
    def _closePath(self):
        self.path.close()


def outlines(canvas, font, shaping, text, x, y, size):
    glyphs = font.getGlyphSet()
    scale = size / font["head"].unitsPerEm
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(shaping, buffer)
    for info, position in zip(buffer.glyph_infos, buffer.glyph_positions):
        glyph = glyphs[font.getGlyphName(info.codepoint)]
        canvas.saveState()
        canvas.translate(x + position.x_offset * scale, HEIGHT - y + position.y_offset * scale)
        canvas.scale(scale, scale)
        pen = OutlinePen(glyphs, canvas.beginPath())
        glyph.draw(pen)
        canvas.drawPath(pen.path, stroke=0, fill=1)
        canvas.restoreState()
        x += position.x_advance * scale


def test_outline_rows_include_danda_and_exclude_column_rule(tmp_path):
    def draw(canvas):
        widths = (6, 7, 8, 6, 7)
        for index, width in enumerate(widths):
            canvas.rect(30 + 10 * index, HEIGHT - 110, width, 10, stroke=0, fill=1)
        canvas.rect(81, HEIGHT - 110, 1, 10, stroke=0, fill=1)
        canvas.rect(25, HEIGHT - 125, 1, 40, stroke=0, fill=1)
        canvas.rect(52, HEIGHT - 114.5, 5, 4.5, stroke=0, fill=1)
        for index, width in enumerate(widths[:4]):
            canvas.rect(30 + 10 * index, HEIGHT - 150, width, 10, stroke=0, fill=1)
        canvas.rect(70, HEIGHT - 150, 1, 10, stroke=0, fill=1)

    path = pdf(tmp_path / "rows.pdf", draw, size=(WIDTH, HEIGHT))
    with open_pdf(path) as document:
        page = document[0]
        [(box, size)] = outline_rows(page, page_geometry(page), [], [])
    assert 26 < box[0] <= 30
    assert box[2] >= 82
    assert box[3] >= 114.5
    assert size == 10


def test_outlined_lead_is_ocr_text_and_not_a_drawing(tmp_path):
    def draw(canvas):
        with TTFont(NOTO) as font:
            shaping = hb.Font(hb.Face(Path(NOTO).read_bytes()))
            outlines(canvas, font, shaping, TITLE, 30, 110, 34)
            for index, text in enumerate(HINDI * 13):
                outlines(canvas, font, shaping, text, 30, 145 + 16 * index, 12)
        framed(canvas, 400, 500, 120, 120)
        for i in range(1, 6):
            canvas.line(400, 280 + 20 * i, 520, 280 + 20 * i)
    result, items, _ = run(tmp_path, draw)
    outlined = [region for region in result["regions"] if region["source"] == "outlined"]
    [story] = [item for item in items if item["kind"] == "STORY"]
    assert any(region["text"] == story["title"] for region in outlined)
    # Allow one Unicode character edit in the OCR headline.
    edits = SequenceMatcher(None, TITLE, story["title"]).get_opcodes()
    assert sum(max(b - a, d - c) for tag, a, b, c, d in edits if tag != "equal") <= 1, story["title"]
    body = " ".join(" ".join(b["text"].split()) for b in story["blocks"] if b["role"] == "BODY")
    assert body.replace(" ।", "।") == " ".join(HINDI * 13)
    assert not any(region["bbox"][0] >= .65 for region in outlined)


def test_unread_ink_is_flagged_even_when_another_story_was_read(tmp_path):
    def draw(canvas):
        line(canvas, TITLE, 30, 100, 24)
        prose(canvas, 30, 135)
        # An unrecognised vector illustration separate from the story.
        for y in range(440, 660, 14):
            for x in range(300, 520, 14):
                canvas.circle(x, HEIGHT - y, 5, stroke=0, fill=1)
    _, items, _ = run(tmp_path, draw)
    [flag] = [f for item in items for f in item["flags"] if f["code"] == "UNREAD_AREA"]
    assert flag["bbox"][0] >= .45 and flag["bbox"][1] >= .45


def test_small_indented_portrait_belongs_to_its_story(tmp_path):
    def draw(canvas):
        line(canvas, TITLE, 34, 130, 25)
        picture(canvas, 225, 105)
        picture(canvas, 42, 15, width=36, height=36, pixels=20)
        prose(canvas, 34, 220)
    result, items, _ = run(tmp_path, draw)
    assert len(result["images"]) == 1
    [story] = items
    assert story["kind"] == "STORY"
    assert [b["role"] for b in story["blocks"]].count("IMAGE") == 1


def test_banner_owns_wall_of_photos_and_columns(tmp_path):
    def draw(canvas):
        line(canvas, "नगर में नया बाजार और पानी की नई लाइन", 66, 110, 29)
        for row in range(3):
            for column in range(5):
                picture(canvas, 30 + 109 * column, 140 + 99 * row, width=96, height=87)
        prose(canvas, 30, 460)
        prose(canvas, 307, 460)
    _, items, _ = run(tmp_path, draw)
    [story] = items
    assert story["kind"] == "STORY"
    assert [b["role"] for b in story["blocks"]].count("IMAGE") == 15
    assert [b["role"] for b in story["blocks"]].count("BODY") == 2


def test_equal_cards_under_a_heading_are_one_uncertain_item(tmp_path):
    def draw(canvas):
        line(canvas, "नगर की ओर से हार्दिक शुभकामना", 45, 108, 27)
        for row in range(6):
            for column in range(5):
                x, y = 40 + 105 * column, 140 + 112 * row
                picture(canvas, x, y)
                line(canvas, "अमर कुमार", x + 4, y + 99, 11)
    _, items, _ = run(tmp_path, draw)
    [cards] = items
    assert cards["kind"] == "UNCERTAIN"
    assert "CARD_GRID" in {flag["code"] for flag in cards["flags"]}
    assert [b["role"] for b in cards["blocks"]].count("IMAGE") == 30


def test_framed_portrait_name_and_saying_stay_together(tmp_path):
    def draw(canvas):
        framed(canvas, 35, 96, 150, 166)
        picture(canvas, 65, 104)
        line(canvas, "अमर कुमार", 65, 211, 19)
        line(canvas, "आप की सदा याद", 55, 241, 11)
    _, items, _ = run(tmp_path, draw)
    [card] = items
    assert card["kind"] == "UNCERTAIN"
    assert {b["role"] for b in card["blocks"]} >= {"IMAGE", "BODY"}


def test_service_entries_and_illustration_stay_inside_one_frame(tmp_path):
    def draw(canvas):
        framed(canvas, 35, 94, 300, 340)
        line(canvas, "आज का राशिफल", 47, 124, 24)
        picture(canvas, 50, 150)
        for index, title in enumerate(["मेष", "मकर", "कर्क"]):
            line(canvas, title, 46, 260 + 58 * index, 18)
            line(canvas, "आज घर पर समय दें", 46, 282 + 58 * index, 11)
    _, items, _ = run(tmp_path, draw)
    [service] = items
    assert service["kind"] != "STORY"
    assert [b["role"] for b in service["blocks"]].count("IMAGE") == 1
    assert all(word in " ".join(b["text"] for b in service["blocks"]) for word in ("मेष", "मकर", "कर्क"))


def test_running_header_is_split_from_adjacent_tab(tmp_path):
    def draw(canvas):
        line(canvas, "नगर समाचार", 44, 55, 11)
        canvas.line(20, HEIGHT - 62, 580, HEIGHT - 62)
        framed(canvas, 40, 65, 35, 35)
        line(canvas, "आज", 44, 70, 11)
        line(canvas, "खास", 44, 85, 11)
        line(canvas, TITLE, 86, 100, 26)
        prose(canvas, 86, 130)
    _, items, all_items = run(tmp_path, draw)
    [header] = [item for item in all_items if item["excluded"] == "FOLIO"]
    assert [b["text"] for b in header["blocks"]] == ["नगर समाचार"]
    assert any(item["title"] == TITLE for item in items)


def test_adjacent_stories_and_boxed_ad_stay_separate(tmp_path):
    def draw(canvas):
        line(canvas, TITLE, 30, 100, 24)
        line(canvas, "पानी की नई लाइन", 320, 100, 24)
        prose(canvas, 30, 135)
        prose(canvas, 320, 135)
        framed(canvas, 310, 250, 246, 180)
        line(canvas, "SALE", 325, 284, 30)
        line(canvas, "Contact 9000000000", 325, 312, 14)
    _, items, _ = run(tmp_path, draw)
    assert [item["title"] for item in items if item["kind"] == "STORY"] == [TITLE, "पानी की नई लाइन"]
    [ad] = [item for item in items if item["kind"] == "AD"]
    assert "9000000000" in " ".join(b["text"] for b in ad["blocks"])


def test_photo_wall_without_body_has_one_titled_item(tmp_path):
    def draw(canvas):
        line(canvas, "नगर में नया बाजार और पानी की नई लाइन", 60, 100, 30)
        for column in range(5):
            picture(canvas, 28 + 112 * column, 139, width=98, height=87)
    _, items, _ = run(tmp_path, draw)
    [wall] = items
    assert wall["title"] and sum(b["role"] == "IMAGE" for b in wall["blocks"]) == 5


def test_three_page_hindi_paper(tmp_path):
    from azt_worker.imports import join_pages, read_layout
    from azt_worker.layout import banners
    from azt_worker.pdf import sha256_file
    from fixtures import image_of

    def header(canvas):
        line(canvas, "नगर का अपना समाचार पत्र", 30, 42, 17)
        canvas.line(22, HEIGHT - 60, 578, HEIGHT - 60)

    def article(canvas, title, x, y, lines=HINDI * 2):
        line(canvas, title, x, y, 30)
        for index, text in enumerate(lines):
            line(canvas, text, x, y + 30 + 16 * index, 11)

    def first(canvas):
        header(canvas)
        article(canvas, TITLE, 31, 103)
        article(canvas, "पानी की नई लाइन", 333, 103)
        line(canvas, "शेष पृष्ठ 3 पर", 31, 227, 11)
        picture(canvas, 342, 231, width=120, height=90)
        line(canvas, "नगर का बाग", 370, 334, 10)
        framed(canvas, 307, 384, 250, 110)
        line(canvas, "SALE", 328, 419, 26)
        line(canvas, "Contact 9000000000", 328, 449, 14)

    def second(canvas):
        header(canvas)
        article(canvas, "बाग में लगाए आम के पेड", 34, 109, HINDI * 3)

    scanned = image_of(pdf(tmp_path / "source-scan.pdf", second, size=(WIDTH, HEIGHT)))

    def third(canvas):
        header(canvas)
        article(canvas, TITLE, 31, 104, ["पृष्ठ 1 से आगे", *HINDI * 2])

    filename = pdf(tmp_path / "three.pdf", first, lambda canvas: canvas.drawImage(
        ImageReader(scanned), 0, 0, WIDTH, HEIGHT), third, size=(WIDTH, HEIGHT))
    sha = sha256_file(filename)
    layouts = [read_layout(filename, n, None, sha) for n in (1, 2, 3)]
    if repeated := banners(layouts):
        layouts = [read_layout(filename, n, None, sha, repeated) for n in (1, 2, 3)]
    stories = [item for item in join_pages(layouts) if item["kind"] == "STORY" and not item["excluded"]]
    assert len(stories) == 3
    assert [item["title"] for item in stories[:2]] == [TITLE, "पानी की नई लाइन"]
    assert "आम" in stories[2]["title"]
    assert [{b["page"] for b in item["blocks"]} for item in stories] == [{1, 3}, {1}, {2}]
    assert any(b["role"] == "CAPTION" and b["text"] == "नगर का बाग" for b in stories[1]["blocks"])
    assert not any("9000000000" in b["text"] for item in stories for b in item["blocks"])
