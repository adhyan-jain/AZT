"""Legacy (glyph-encoded) Hindi fonts -> Unicode.

Every entry was read from the glyphs of the font embedded in real issues, not
copied from a converter. A code that was never seen in a font's glyphs is not
in its table and is reported as unmapped.

The fonts share one layout (Kruti Dev) except for a few codes, mainly the curly
quotes, which select the half forms of SHA/SSA differently from font to font.

Text is in glyph order: the short-i sign is typed before its consonant cluster
and the reph after the syllable it sits on; both are moved here.
"""

import re
import unicodedata

MAPPING_VERSION = "krutidev-1"

_PRE_I, _REPH, _COLON = "\x01", "\x02", "\x03"

_BASE = {
    "!": "!", '"': "ष्", "#": "रु", "%": _COLON, "&": "-", "'": "श्", ")": "द्ध", "*": "’", "+": "़",
    ",": "ए", "-": ".", ".": "ण्", "/": "ध्", ":": "रू", ";": "य", "<": "ढ", "=": "त्र", ">": "झ",
    "?": "घ्", "@": "/", "A": "।", "B": "ठ", "C": "ब्", "D": "क्", "E": "म्", "F": "थ्", "H": "भ्",
    "I": "प्", "J": "श्र", "K": "ज्ञ", "L": "स्", "M": "ड", "N": "छ", "O": "व्", "P": "च्", "Q": "फ",
    "R": "त्", "S": "ै", "T": "ज्", "U": "न्", "V": "ट", "W": "ॅ", "X": "ग्", "Y": "ल्", "Z": _REPH,
    "[": "ख्", "\\": "?", "]": ",", "^": "‘", "_": "ऋ", "`": "ृ", "a": "ं", "b": "इ", "c": "ब",
    "d": "क", "e": "म", "f": _PRE_I, "g": "ह", "h": "ी", "i": "प", "j": "र", "k": "ा", "l": "स",
    "m": "उ", "n": "द", "o": "व", "p": "च", "q": "ु", "r": "त", "s": "े", "t": "ज", "u": "न",
    "v": "अ", "w": "ू", "x": "ग", "y": "ल", "z": "्र", "{": "क्ष्", "|": "द्य", "}": "द्व", "~": "्",
    "¡": "ँ", "ª": "्र", "¶": "फ्", "º": "ह्", "¼": "(", "½": ")", "Å": "ऊ", "Ì": "द्द", "Ø": "क्र",
    "Ù": "त्त्", "Ü": "श्", "Ý": "फ्र", "Þ": "”", "ß": "“", "â": "हृ", "ã": "ह्म", "ä": "क्त",
    "æ": "द्र", "ç": "प्र", "ê": "ट्ट", "ì": "ड्ड", "í": "द्द", "î": "्य", "ù": "द्म", "Ÿ": "त्त्",
    "˜": "द्भ", "–": "दृ", "—": "कृ", "‚": "ॉ",
    **{d: d for d in "0123456789"},
}

# Codes that differ per font: only what that font's glyphs showed.
_PER_FONT = {
    "krutidev010": {"’": "ष्", "“": "श्", "”": "श्"},
    "krutidev010condensed": {"‘": "श्", "’": "श्", "”": "ष्"},
    "krutidev010bold": {"’": "श्", "è": "ध्"},
    "krutidev020wide": {},
    "krutidev040italic": {"‘": "श्"},
    "krutidev060thin": {},
    "krutidev100condensed": {},
    "krutidev160": {"‘": "श्"},
    "krutidev160condensed": {},
    "krutidev180": {"”": "ष्"},
    "krutidev200": {},
    "krutidev240": {},
    "krutidev240thin": {},
    "krutidev500bold": {"è": "ध्"},
    "kruti-dev732": {"’": "श्"},
    "bhartiya-hindi_053": {},
}

# Fonts whose converted text was checked against the rendered page of the two
# sample issues (tools/evaluate.py): by OCR, and by eye where OCR is weak or the
# face is rare. Anything else is read by OCR.
VALIDATED_FONTS = frozenset(_PER_FONT)

_SYMBOL_FONT = re.compile(r"bullet|dingbat|wingding|webding")  # list markers, typed as ordinary letters
_LEGACY_FAMILY = re.compile(r"kruti|devlys|chanakya|bhartiya|shusha|walkman|shivaji|shreelipi|shree-dev|aps-c-dv")

_C = "[\u0915-\u0939\u0958-\u095f]\u093c?"  # consonant, optional nukta
_CLUSTER = f"(?:{_C}\u094d)*{_C}(?:\u094d\u0930)?"
_MATRA = "\u093e-\u094c\u0962\u0963"
_SIGNS = "\u0901-\u0903"


def font_key(name: str) -> str:
    return re.sub(r"^[A-Z]{6}\+", "", name).lower().replace(".", "_").replace(" ", "")


def is_legacy_font(name: str) -> bool:
    return bool(_LEGACY_FAMILY.search(font_key(name)))


def legacy_table(name: str) -> dict[str, str] | None:
    """The mapping for a validated font, else None."""
    key = font_key(name)
    if key not in VALIDATED_FONTS:
        return None
    return {**_BASE, **_PER_FONT[key]}


def _compose(s: str) -> str:
    # A half form followed by the vertical stem is the full consonant.
    s = s.replace("\u094d\u093e", "")
    # Vowel signs typed stroke by stroke; a sign typed before the stroke moves after it.
    s = re.sub("([\u0901\u0902])([\u093e-\u094c])", r"\2\1", s)
    for a, b in (
        ("अा", "आ"), ("आे", "ओ"), ("आै", "औ"), ("आॅ", "ऑ"), ("अॉ", "ऑ"), ("अॅ", "ॲ"), ("एे", "ऐ"),
        ("ाे", "ो"), ("ाै", "ौ"), ("ाॅ", "ॉ"), ("इ" + _REPH, "ई"),
    ):
        s = s.replace(a, b)
    # Rakar typed after a vowel sign belongs to the consonant before it.
    s = re.sub(f"([{_MATRA}])(\u094d\u0930)", r"\2\1", s)
    s = re.sub(f"{_PRE_I}({_CLUSTER})", "\\1\u093f", s)
    s = re.sub(f"({_CLUSTER}[{_MATRA}]?[{_SIGNS}]?){_REPH}", "\u0930\u094d\\1", s)
    # The colon glyph doubles as visarga inside a word.
    s = re.sub(f"(?<=[\u0915-\u0939{_MATRA}]){_COLON}(?=[\u0915-\u0939])", "\u0903", s)
    return s.replace(_COLON, ":")


def convert(runs: list[tuple[str, str]]) -> tuple[str, list[dict], list[str]]:
    """Convert one line given as (font, raw text) pieces.

    Pieces in non-legacy fonts pass through. Returns (NFC text, unmapped
    characters as {"char", "font"}, warning codes).
    """
    out, unmapped, warnings = [], [], []
    for font, text in runs:
        if _SYMBOL_FONT.search(font_key(font)):
            out.append(re.sub(r"\S", "•", text))
            continue
        table = legacy_table(font)
        if table is None:
            out.append(text)
            continue
        for ch in text:
            if ch in table:
                out.append(table[ch])
            elif ch.isspace():
                out.append(" ")
            else:
                unmapped.append({"char": ch, "font": font})
                out.append("\ufffd")
    s = _compose("".join(out))
    if _PRE_I in s or _REPH in s:
        warnings.append("MATRA_UNPLACED")
        s = s.replace(_PRE_I, "\u093f").replace(_REPH, "\u0930\u094d")
    return unicodedata.normalize("NFC", s), unmapped, warnings
