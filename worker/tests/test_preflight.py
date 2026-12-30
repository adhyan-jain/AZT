import json
import subprocess
import sys

import fixtures
import pytest
from reportlab.lib.pdfencrypt import StandardEncryption

from azt_worker.preflight import preflight


def codes(result):
    return [i.code for i in result.issues]


def test_good_file(tmp_path):
    path = fixtures.pdf(tmp_path / "a.pdf", fixtures.unicode_page(), fixtures.unicode_page(["दूसरा पन्ना यहाँ"]))
    result = preflight(path)
    assert result.status == "ok" and result.page_count == 2 and len(result.sha256) == 64
    assert (result.pages[0].width_pt, result.pages[0].height_pt, result.pages[0].rotation) == (400, 600, 0)
    assert result.duplicate_groups == []
    json.dumps(result.to_dict())


@pytest.mark.parametrize("content,code", [
    (b"hello", "NOT_PDF"),
    (b"%PDF-1.4\nthis is not a document", "CORRUPT"),
])
def test_bad_bytes(tmp_path, content, code):
    path = tmp_path / "bad.pdf"
    path.write_bytes(content)
    result = preflight(str(path))
    assert result.status == "rejected" and code in codes(result)


def test_missing_file(tmp_path):
    assert codes(preflight(str(tmp_path / "none.pdf"))) == ["FILE_NOT_FOUND"]


def test_encrypted(tmp_path):
    path = fixtures.pdf(tmp_path / "e.pdf", fixtures.unicode_page(), encrypt=StandardEncryption("secret"))
    result = preflight(path)
    assert result.status == "rejected" and codes(result) == ["ENCRYPTED"]


def test_duplicate_spread_rotation_and_trim(tmp_path):
    def spread(c):
        c.setPageSize((800, 600))
        fixtures.draw_lines(c, ["दो पन्ने एक साथ"], fixtures.unicode_font())

    def rotated(c):
        c.setPageSize((400, 600))
        c.setPageRotation(90)
        fixtures.draw_lines(c, ["घुमा पन्ना"], fixtures.unicode_font(), y=300)

    path = fixtures.pdf(tmp_path / "m.pdf", fixtures.unicode_page(), fixtures.unicode_page(), spread, rotated)
    result = preflight(path)
    assert result.status == "ok"
    assert result.duplicate_groups == [[1, 2]]
    assert [p.double_spread for p in result.pages] == [False, False, True, False]
    assert result.pages[3].rotation == 90 and result.pages[3].width_pt == 400
    assert {"DUPLICATE_PAGE", "DOUBLE_SPREAD", "ROTATED", "NO_TRIM_BOX"} <= set(codes(result))


def test_trim_from_crop_marks(tmp_path):
    def marks(c):
        c.setLineWidth(0.25)
        for x in (30, 370):
            c.line(x, 0, x, 20)
            c.line(x, 580, x, 600)
        for y in (40, 560):
            c.line(0, y, 20, y)
            c.line(380, y, 400, y)
        fixtures.draw_lines(c, fixtures.UNICODE_LINES, fixtures.unicode_font(), x=50, y=500)

    page = preflight(fixtures.pdf(tmp_path / "c.pdf", marks)).pages[0]
    assert page.trim_source == "cropmarks"
    assert page.trim_box == pytest.approx([30, 40, 370, 560], abs=0.5)


def test_cli_reports_errors_as_json(tmp_path):
    path = tmp_path / "bad.pdf"
    path.write_bytes(b"%PDF-1.4\ngarbage")
    for command in (["preflight"], ["extract"], ["render", "--out", str(tmp_path / "o")]):
        run = subprocess.run([sys.executable, "-m", "azt_worker", *command, str(path)],
                             capture_output=True, text=True)
        assert run.returncode == 2 and "Traceback" not in run.stderr
        assert "CORRUPT" in run.stdout
        json.loads(run.stdout)
