"""Expected values were typeset with the glyphs embedded in the real fonts and
read by eye, not produced by this converter."""

import unicodedata

import pytest

from azt_worker import legacy

PAIRS = [
    ("vkWfQl dk VkbEl", "ऑफिस का टाइम्स"),
    ("lekpkj", "समाचार"),
    ("dk;ZØe", "कार्यक्रम"),
    ("foÜo", "विश्व"),
    ("f}rh;", "द्वितीय"),
    (";q)", "युद्ध"),
    ("mŸkj izns'k", "उत्तर प्रदेश"),
    ("v˜qr", "अद्भुत"),
    ("mÌs';", "उद्देश्य"),
    ('la?k"kZ', "संघर्ष"),
    ("LFkkiuk", "स्थापना"),
    ("fofHkUu", "विभिन्न"),
    ("vk'khokZn", "आशीर्वाद"),
    ("/keZ", "धर्म"),
    ("xq#", "गुरु"),
    (":i", "रूप"),
    ("LokLF;", "स्वास्थ्य"),
    ("{ks=h;", "क्षेत्रीय"),
    ("Kku", "ज्ञान"),
    ("Jh", "श्री"),
    ("nq%[k", "दुःख"),
    ("bZ'oj", "ईश्वर"),
    ("fnYyh", "दिल्ली"),
    ("vkt+knh", "आज़ादी"),
    ("iqfyl", "पुलिस"),
    ("baLVhVîwV", "इंस्टीट्यूट"),
    ("v‚fQl", "ऑफिस"),
    ("gfj;k.kk", "हरियाणा"),
    ("vkSj ,oa ,sls", "और एवं ऐसे"),
    ("_f\"k", "ऋषि"),
    ("d`i;k", "कृपया"),
    ("psrUk", "चेतन"),
    ("egku~", "महान्"),
    ("gk¡", "हाँ"),
    ("Vªd M+ <+", "ट्रक ड़ ढ़"),
    ("¼nks½ \\ ] A", "(दो) ? , ।"),
]


def convert(raw, font="ABCDEF+KrutiDev010"):
    return legacy.convert([(font, raw)])


@pytest.mark.parametrize("raw,expected", PAIRS)
def test_pairs(raw, expected):
    text, unmapped, warnings = convert(raw)
    assert text == unicodedata.normalize("NFC", expected)
    assert unmapped == [] and warnings == []


def test_quote_codes_differ_between_variants():
    assert convert("fo’o", "KrutiDev010")[0] == "विष्व"
    assert convert("fo’o", "KrutiDev010Condensed")[0] == "विश्व"


def test_half_dha_exists_only_where_its_glyph_was_seen():
    assert convert("izcaèk", "KrutiDev500Bold")[0] == "प्रबंध"
    assert convert("izcaèk", "KrutiDev010")[1]


def test_code_without_a_seen_glyph_is_reported_not_guessed():
    text, unmapped, _ = convert("d$")
    assert unmapped == [{"char": "$", "font": "ABCDEF+KrutiDev010"}]
    assert text == "क\ufffd"


def test_english_runs_pass_through():
    text, _, _ = legacy.convert([("KrutiDev010", "uke "), ("ArialMT", "for sale")])
    assert text == "नाम for sale"


def test_unregistered_legacy_family_has_no_table():
    assert legacy.is_legacy_font("XYZABC+DevLys010")
    assert legacy.legacy_table("DevLys010") is None
    assert legacy.legacy_table("KrutiDev999") is None
    assert not legacy.is_legacy_font("ArialMT")
    assert legacy.font_key("ABCDEF+BHARTIYA-HINDI.053") == "bhartiya-hindi_053"


def test_stray_sign_is_flagged():
    assert convert("dk f")[2] == ["MATRA_UNPLACED"]


def test_symbol_font_letters_are_list_markers():
    text, unmapped, warnings = legacy.convert([("ABCDEF+CommonBullets", "6 "), ("Webdings", "n")])
    assert text == "• •" and not unmapped and not warnings
