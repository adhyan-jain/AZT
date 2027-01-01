"""Scoring a region's text and choosing native, converted or OCR."""

import re
import unicodedata
from difflib import SequenceMatcher

_CONSONANT = "\u0915-\u0939\u0958-\u095f\u0978-\u097f"
_INVALID = re.compile(
    # a vowel sign or virama must sit on a consonant (or its nukta)
    f"(?<![{_CONSONANT}\u093c])[\u093e-\u094d\u0962\u0963]"
    # nukta only after a consonant
    f"|(?<![{_CONSONANT}])\u093c"
    # candrabindu/anusvara/visarga need a letter or vowel sign before them
    "|(?<![\u0904-\u0939\u093c\u093e-\u094c\u0958-\u097f])[\u0901-\u0903]"
)

LEGACY_MISMATCH = (0.5, 75.0)  # agreement below, OCR confidence at least
NATIVE_MISMATCH = (0.6, 60.0)
MIN_COMPARABLE = 8  # characters; OCR of shorter snippets proves nothing


def invalid_sequences(text: str) -> int:
    return len(_INVALID.findall(text))


def doubtful_headline(text: str) -> bool:
    text = unicodedata.normalize("NFC", text)
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    for ch in text:
        if ch in pairs.values():
            stack.append(ch)
        elif ch in pairs and (not stack or stack.pop() != pairs[ch]):
            return True
    if stack or invalid_sequences(text) or "\ufffd" in text or any(unicodedata.category(ch) == "Co" for ch in text):
        return True
    if re.search(r"(?:^|[(\[{।॥])\s*।|।(?=[\u0900-\u0939A-Za-z])", text):
        return True
    hindi = r"[\u0900-\u0963\u0972-\u097f]"
    return bool(re.search(rf"{hindi}[A-Za-z]|[A-Za-z]{hindi}|{hindi}\s+[a-z](?:\s|$)|(?:^|\s)[a-z]\s+{hindi}", text))


def normalize(text: str) -> str:
    """Display normalisation: NFC, tidy spaces, ASCII bar used as danda."""
    text = unicodedata.normalize("NFC", text).replace("\u200b", "")
    text = re.sub("(?<=[\u0900-\u097f])( ?)\\|", "\\1\u0964", text)
    return "\n".join(re.sub(r"\s+", " ", line).strip() for line in text.split("\n")).strip()


def comparison_key(text: str) -> str:
    """Letters, marks and digits only, so spacing and punctuation do not count."""
    out = []
    for ch in unicodedata.normalize("NFC", text):
        kind = unicodedata.category(ch)[0]
        if kind in "LM":
            out.append(ch.lower())
        elif kind == "N":
            out.append(str(unicodedata.digit(ch, ch)))
    return "".join(out)


def agreement(a: str, b: str) -> float | None:
    """Character similarity 0..1, or None when too short to compare."""
    a, b = comparison_key(a), comparison_key(b)
    if len(a) < MIN_COMPARABLE:
        return None
    return SequenceMatcher(None, a, b, autojunk=False).ratio()


def decide(
    candidate: str, *, legacy: str, unmapped: int, ocr_text: str, ocr_conf: float
) -> tuple[str, float, list[str]]:
    """Pick the source of a region's text.

    `legacy` is "none", "validated" or "unvalidated". Returns (method,
    confidence 0..1, warning codes); method is "native", "converted" or "ocr".
    """
    warnings: list[str] = []
    native = "converted" if legacy == "validated" else "native"
    length = max(len(comparison_key(candidate)), 1)
    bad = invalid_sequences(candidate)
    score = agreement(candidate, ocr_text)
    have_ocr = bool(comparison_key(ocr_text))

    def ocr(code):
        warnings.append(code)
        if not have_ocr:
            warnings.append("OCR_EMPTY")
        return "ocr", round(ocr_conf / 100, 3), warnings

    if legacy == "unvalidated":
        return ocr("UNVALIDATED_FONT")
    if "\ufffd" in candidate and not unmapped or any("\ue000" <= c <= "\uf8ff" for c in candidate):
        return ocr("UNREADABLE_NATIVE_TEXT")
    if unmapped:
        warnings.append("UNMAPPED_CHARS")
        if unmapped / length > 0.05 and have_ocr:
            return ocr("TOO_MANY_UNMAPPED")
    if bad:
        warnings.append("INVALID_SEQUENCE")
    if score is None:
        if not have_ocr:
            warnings.append("UNVERIFIED")
        confidence = 0.7 if not bad and not unmapped else 0.4
        return native, confidence, warnings
    threshold, needed = LEGACY_MISMATCH if legacy == "validated" else NATIVE_MISMATCH
    if score < threshold and ocr_conf >= needed:
        return ocr("NATIVE_TEXT_MISMATCH")
    if score < 0.8:
        warnings.append("LOW_OCR_AGREEMENT")
    confidence = score - min(0.3, (bad + unmapped) / length * 3)
    return native, round(max(confidence, 0.0), 3), warnings
