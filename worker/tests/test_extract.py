import json

import fixtures
import pytest
from reportlab.lib.utils import ImageReader

from azt_worker import spans
from azt_worker import quality
from azt_worker.errors import WorkerError
from azt_worker.extract import Config, extract_page
from azt_worker.geometry import join_tiles
from azt_worker.layout import read_graphics
from azt_worker.pdf import get_page, open_pdf
from azt_worker.render import render_pages

DEBUG = Config(debug=True)


def all_text(result):
    return "\n".join(r["text"] for r in result["regions"])


def test_a_large_initial_stays_separate_from_the_baseline_it_shares():
    initial = spans.Char("न", "Display", 29, "#000000", 0, (30, 78, 50, 102), 30, 50, 100, 29)
    small = [spans.Char(ch, "Body", 11, "#000000", 0, (x, 91, x + 5, 102), x, x + 5, 100, 11)
             for x, ch in zip(range(51, 200, 5), "गर में नया बाजार खुला")]
    cap, body = spans.group_lines([initial, *small])
    assert [c.text for c in cap.chars] == ["न"]
    assert body.chars[0].text == "ग"


def assert_close(found, expected, at_least=0.85):
    score = quality.agreement("\n".join(expected), found)
    assert score >= at_least, (score, found)


def test_unicode_hindi_is_read_natively(tmp_path):
    path = fixtures.pdf(tmp_path / "u.pdf", fixtures.unicode_page())
    result = extract_page(path, 1)
    assert [r["method"] for r in result["regions"]] == ["native"]
    region = result["regions"][0]
    assert region["text"].split("\n") == fixtures.UNICODE_LINES
    assert region["id"] == "p1-r001" and region["size_pt"] == 20 and region["color"] == "#000000"
    assert all(0 <= v <= 1 for v in region["bbox"])
    assert region["bbox"][0] == pytest.approx(40 / 400, abs=0.01)
    assert region["confidence"] > 0.85
    a, b, c, d, e, f = result["geometry"]["transform"]
    assert (a * 40 + c * 520 + e, b * 40 + d * 520 + f) == pytest.approx((0.1, 80 / 600))
    json.dumps(result)


def test_legacy_font_is_converted(tmp_path):
    font = fixtures.legacy_font("KrutiDev010", str(tmp_path))
    path = fixtures.pdf(tmp_path / "k.pdf", lambda c: fixtures.draw_lines(c, fixtures.LEGACY_LINES, font))
    result = extract_page(path, 1, DEBUG)
    assert [r["method"] for r in result["regions"]] == ["converted"]
    region = result["regions"][0]
    assert region["text"].split("\n") == fixtures.LEGACY_UNICODE
    assert region["raw_text"].split("\n") == fixtures.LEGACY_LINES
    assert region["ocr_agreement"] > 0.8


def test_unvalidated_legacy_font_goes_to_ocr(tmp_path):
    font = fixtures.legacy_font("DevLys010", str(tmp_path))
    path = fixtures.pdf(tmp_path / "d.pdf", lambda c: fixtures.draw_lines(c, fixtures.LEGACY_LINES, font))
    region = extract_page(path, 1)["regions"][0]
    assert region["method"] == "ocr" and "UNVALIDATED_FONT" in region["warnings"]
    assert_close(region["text"], fixtures.LEGACY_UNICODE)
    assert region["native_raw_text"].split("\n") == fixtures.LEGACY_LINES


def test_broken_to_unicode_goes_to_ocr(tmp_path):
    font = fixtures.legacy_font("MysterySans", str(tmp_path))
    path = fixtures.pdf(tmp_path / "b.pdf", lambda c: fixtures.draw_lines(c, fixtures.LEGACY_LINES, font))
    result = extract_page(path, 1)
    region = result["regions"][0]
    assert region["method"] == "ocr" and "NATIVE_TEXT_MISMATCH" in region["warnings"]
    assert_close(region["text"], fixtures.LEGACY_UNICODE)
    assert len(result["regions"]) == 1  # native and OCR text are never both reported


def test_mixed_hindi_english(tmp_path):
    def page(c):
        fixtures.draw_lines(c, fixtures.UNICODE_LINES[:2], fixtures.unicode_font())
        fixtures.draw_lines(c, ["Weekly market opens today", "Call for free delivery"], "Helvetica", y=300)

    result = extract_page(fixtures.pdf(tmp_path / "m.pdf", page), 1)
    assert [r["method"] for r in result["regions"]] == ["native", "native"]
    assert "Weekly market opens today" in all_text(result) and fixtures.UNICODE_LINES[0] in all_text(result)


def test_only_suspect_regions_need_ocr_after_calibration(tmp_path):
    wrong = fixtures.legacy_font("MysterySans", str(tmp_path))

    def page(c):
        fixtures.draw_lines(c, fixtures.UNICODE_LINES, fixtures.unicode_font(), y=520)
        fixtures.draw_lines(c, fixtures.UNICODE_LINES, fixtures.unicode_font(), y=345)
        fixtures.draw_lines(c, fixtures.LEGACY_LINES, wrong, y=165)

    result = extract_page(fixtures.pdf(tmp_path / "calibration.pdf", page), 1)
    assert [r["method"] for r in result["regions"]] == ["native", "native", "ocr"]
    assert "TEXT_LAYER_SAMPLED" in result["regions"][1]["warnings"]
    assert result["regions"][1]["ocr_confidence"] is None
    assert "NATIVE_TEXT_MISMATCH" in result["regions"][2]["warnings"]


def test_rotated_page(tmp_path):
    def page(c):
        c.setPageSize((400, 600))
        c.setPageRotation(90)  # reportlab swaps the media box: 600x400 shown as 400x600
        c.translate(600, 0)
        c.rotate(90)
        fixtures.draw_lines(c, fixtures.UNICODE_LINES, fixtures.unicode_font())

    result = extract_page(fixtures.pdf(tmp_path / "r.pdf", page), 1, DEBUG)
    geometry = result["geometry"]
    assert (geometry["rotation"], geometry["width_pt"], geometry["height_pt"]) == (90, 400, 600)
    region = result["regions"][0]
    assert region["text"].split("\n") == fixtures.UNICODE_LINES
    assert region["angle"] == 0 and region["ocr_agreement"] > 0.9
    assert region["bbox"][0] == pytest.approx(0.1, abs=0.01) and region["bbox"][1] < 0.15


@pytest.mark.parametrize("angle,code", [(0, None), (2.0, "DESKEWED"), (90, "ORIENTATION_CORRECTED")])
def test_scanned_page(tmp_path, angle, code):
    lines = fixtures.UNICODE_LINES * 3
    source = fixtures.pdf(tmp_path / "s.pdf", fixtures.unicode_page(lines))
    result = extract_page(fixtures.scanned_pdf(tmp_path / "scan.pdf", source, angle=angle), 1)
    assert result["regions"] and all(r["method"] == "ocr" and r["source"] == "image" for r in result["regions"])
    assert_close(all_text(result), lines, 0.8)
    assert {"code": "NO_NATIVE_TEXT", "native_chars": 0} in result["warnings"]
    if code:
        assert code in result["regions"][0]["warnings"]
    for region in result["regions"]:
        assert all(0 <= v <= 1 for v in region["bbox"])


def test_invisible_and_duplicate_layers(tmp_path):
    def page(c):
        fixtures.unicode_page()(c)
        fixtures.unicode_page()(c)  # the same text stacked twice
        hidden = c.beginText(40, 200)
        hidden.setFont("Helvetica", 12)
        hidden.setTextRenderMode(3)
        hidden.textOut("hidden words nobody sees")
        c.drawText(hidden)

    result = extract_page(fixtures.pdf(tmp_path / "l.pdf", page), 1)
    assert all_text(result).split("\n") == fixtures.UNICODE_LINES
    assert {w["code"] for w in result["warnings"]} >= {"DUPLICATE_TEXT_LAYER", "INVISIBLE_TEXT"}


def test_adjacent_narrow_glyphs_are_not_duplicates(tmp_path):
    path = fixtures.pdf(tmp_path / "n.pdf", lambda c: fixtures.draw_lines(c, ["ill llama"], "Helvetica", size=48))
    result = extract_page(path, 1)
    assert all_text(result) == "ill llama" and result["warnings"] == []


def test_cache(tmp_path):
    path = fixtures.pdf(tmp_path / "c.pdf", fixtures.unicode_page())
    cache = tmp_path / "cache"
    first = extract_page(path, 1, cache_dir=str(cache))
    stored = list(cache.rglob("*.json"))
    assert len(stored) == 1
    stored[0].write_text(json.dumps({"from": "cache"}))
    assert extract_page(path, 1, cache_dir=str(cache)) == {"from": "cache"}
    extract_page(path, 1, Config(lang="hin"), cache_dir=str(cache))
    assert len(list(cache.rglob("*.json"))) == 2
    stored[0].write_text("{broken")
    assert extract_page(path, 1, cache_dir=str(cache)) == first


def test_page_out_of_range(tmp_path):
    path = fixtures.pdf(tmp_path / "o.pdf", fixtures.unicode_page())
    with pytest.raises(WorkerError) as error:
        extract_page(path, 2)
    assert error.value.code == "PAGE_OUT_OF_RANGE"


def test_render(tmp_path):
    path = fixtures.pdf(tmp_path / "p.pdf", fixtures.unicode_page(), fixtures.unicode_page())
    out = tmp_path / "out"
    pages = render_pages(path, str(out), preview_px=900, thumb_px=150)
    assert [(p["width"], p["height"]) for p in pages] == [(600, 900), (600, 900)]
    assert sorted(f.name for f in out.iterdir()) == [
        "page-001.jpg", "page-001.thumb.jpg", "page-002.jpg", "page-002.thumb.jpg"]


def test_italic_overhang_does_not_swallow_word_spaces(tmp_path):
    def page(c):
        # Words placed by position, with no space character in the content.
        c.setFont("Helvetica-Oblique", 40)
        c.drawString(40, 500, "fifth")
        c.drawString(40 + c.stringWidth("fifth ", "Helvetica-Oblique", 40), 500, "floor")

    assert all_text(extract_page(fixtures.pdf(tmp_path / "i.pdf", page), 1)) == "fifth floor"


def test_hyphen_at_line_end_is_kept(tmp_path):
    path = fixtures.pdf(tmp_path / "h.pdf", lambda c: fixtures.draw_lines(c, ["well-", "known route"], "Helvetica"))
    assert all_text(extract_page(path, 1)) == "well-\nknown route"


def test_condensed_type_keeps_word_spaces(tmp_path):
    def page(c):
        c.scale(0.5, 1)
        c.setFont("Helvetica", 40)
        c.drawString(80, 500, "fifth")
        c.drawString(80 + c.stringWidth("fifth ", "Helvetica", 40), 500, "floor")

    assert all_text(extract_page(fixtures.pdf(tmp_path / "n.pdf", page), 1)) == "fifth floor"


def test_zero_glyph_width_does_not_split_words(tmp_path, monkeypatch):
    def no_width(font, code, size, width):
        width.value = 0
        return 1

    monkeypatch.setattr(spans.raw, "FPDFFont_GetGlyphWidth", no_width)
    path = fixtures.pdf(tmp_path / "z.pdf", lambda c: fixtures.draw_lines(c, ["fifth floor"], "Helvetica"))
    assert all_text(extract_page(path, 1)) == "fifth floor"


def test_a_line_does_not_cross_a_drawn_column_rule(tmp_path):
    def page(c):
        c.setFont("Helvetica", 20)
        c.drawString(40, 300, "left side words ")  # the trailing space reaches past the rule
        c.drawString(c.stringWidth("left side words") + 49, 300, "right side words")
        c.line(c.stringWidth("left side words") + 44, 280, c.stringWidth("left side words") + 44, 340)

    result = extract_page(fixtures.pdf(tmp_path / "r.pdf", page), 1)
    assert sorted(l["text"] for r in result["regions"] for l in r["lines"]) == ["left side words", "right side words"]


def test_a_picture_cut_into_strips_is_one_picture(tmp_path):
    art = fixtures.image_of(fixtures.pdf(tmp_path / "s.pdf", fixtures.unicode_page())).crop((120, 200, 1320, 800))

    def page(c):
        fixtures.draw_lines(c, ["Weekly market opens today", "Call for free delivery"], "Helvetica",
                            y=560, size=14, leading=20)
        for i in range(30):  # 300 x 150 pt as 5 pt strips, none large enough to be read alone
            c.drawImage(ImageReader(art.crop((0, i * 20, 1200, i * 20 + 20))), 30, 245 - i * 5, 300, 5)

    path = fixtures.pdf(tmp_path / "t.pdf", page)
    result = extract_page(path, 1)
    read = "\n".join(r["text"] for r in result["regions"] if r["source"] == "image")
    assert_close(read, fixtures.UNICODE_LINES, 0.8)
    [picture] = read_graphics(get_page(open_pdf(path), 1)).pictures
    assert picture == pytest.approx((30, 350, 330, 500), abs=1)


def test_photos_side_by_side_are_not_joined():
    photos = [(0, 0, 50, 70), (50, 0, 100, 70), (0, 70, 50, 140)]
    assert join_tiles(photos, 10_000) == photos


def test_thin_pictures_that_only_outline_an_area_are_not_joined():
    frame = [(0, 0, 300, 3), (0, 3, 3, 200)]
    assert join_tiles(frame, 10_000) == frame
