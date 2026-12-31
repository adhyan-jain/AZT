"""Thin wrapper around the tesseract binary, plus orientation and deskew."""

import io
import os
import subprocess
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
from PIL import Image

from .errors import WorkerError

TIMEOUT = 180


@dataclass
class OcrLine:
    text: str
    bbox: tuple[float, float, float, float]  # pixels of the image passed in
    conf: float  # 0..100
    block: int


@dataclass
class OcrResult:
    lines: list[OcrLine]

    @property
    def text(self) -> str:
        return "\n".join(l.text for l in self.lines)

    @property
    def conf(self) -> float:
        weight = sum(len(l.text) for l in self.lines)
        return sum(l.conf * len(l.text) for l in self.lines) / weight if weight else 0.0


def _run(img: Image.Image, args: list[str]) -> str:
    buf = io.BytesIO()
    img.save(buf, "PPM")
    try:
        proc = subprocess.run(
            ["tesseract", "stdin", "stdout", "--dpi", "300", *args],
            input=buf.getvalue(), capture_output=True, timeout=TIMEOUT,
            env={**os.environ, "OMP_THREAD_LIMIT": "1"},
        )
    except FileNotFoundError:
        raise WorkerError("OCR_UNAVAILABLE", "tesseract is not installed") from None
    except subprocess.TimeoutExpired:
        raise WorkerError("OCR_TIMEOUT", f"tesseract exceeded {TIMEOUT}s") from None
    if proc.returncode:
        raise WorkerError("OCR_FAILED", f"tesseract exit {proc.returncode}")
    return proc.stdout.decode("utf-8", "replace")


@lru_cache(maxsize=1)
def version() -> str:
    try:
        out = subprocess.run(["tesseract", "--version"], capture_output=True, text=True, timeout=30).stdout
    except FileNotFoundError:
        return "none"
    return out.split()[1] if out else "unknown"


def recognise(img: Image.Image, *, lang: str = "hin+eng", psm: int = 6) -> OcrResult:
    rows = _run(img, ["-l", lang, "--psm", str(psm), "tsv"]).splitlines()[1:]
    lines: dict[tuple, list] = {}
    for row in rows:
        f = row.split("\t")
        if len(f) < 12 or f[0] != "5" or not f[11].strip() or float(f[10]) < 0:
            continue
        x, y, w, h = map(int, f[6:10])
        lines.setdefault((int(f[2]), int(f[3]), int(f[4])), []).append((x, y, x + w, y + h, float(f[10]), f[11]))
    out = []
    for (block, _, _), words in sorted(lines.items()):
        out.append(OcrLine(
            " ".join(w[5] for w in words),
            (min(w[0] for w in words), min(w[1] for w in words), max(w[2] for w in words), max(w[3] for w in words)),
            sum(w[4] * len(w[5]) for w in words) / sum(len(w[5]) for w in words),
            block,
        ))
    return OcrResult(out)


def orientation(img: Image.Image) -> int:
    """Degrees to rotate anticlockwise (0/90/180/270) to make the page upright.

    Tesseract's own orientation detection is not used: on Devanagari (the
    headline joins each word into one blob) it gives up or answers confidently
    and wrongly. A small copy is read each way instead; psm 6 cannot read
    sideways or upside-down lines, so only the upright copy scores well."""
    small = img.copy()
    small.thumbnail((1600, 1600))

    def score(angle):
        result = recognise(small.rotate(angle, expand=True), psm=6)
        return sum(l.conf * len(l.text) for l in result.lines if l.conf >= 60)

    scores = {angle: score(angle) for angle in (0, 90, 180, 270)}
    best = max(scores, key=scores.get)
    return best if scores[best] > 1.3 * scores[0] else 0


def skew_angle(img: Image.Image, limit: float = 5.0, step: float = 0.25) -> float:
    """Anticlockwise rotation (degrees) that makes text rows sharpest."""
    small = img.convert("L")
    small.thumbnail((900, 900))
    a = np.asarray(small)
    ink = Image.fromarray(((a < a.mean() - 30) * 255).astype(np.uint8))

    def sharpness(angle):
        rows = np.asarray(ink.rotate(angle), dtype=np.float64).sum(axis=1)
        return float(np.square(np.diff(rows)).sum())

    angles = np.arange(-limit, limit + step / 2, step)
    best = max(angles, key=sharpness)
    return float(best) if sharpness(best) > 1.02 * sharpness(0.0) else 0.0


def unrotate_polygon(box, angle: float, original: tuple[int, int], rotated: tuple[int, int]):
    """Map the four corners from the OCR image back to the original image."""
    t = np.radians(angle)
    cos, sin = np.cos(t), np.sin(t)
    x0, y0, x1, y1 = box
    corners = []
    for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        dx, dy = x - rotated[0] / 2, y - rotated[1] / 2
        corners.append((float(np.clip(original[0] / 2 + dx * cos - dy * sin, 0, original[0])),
                        float(np.clip(original[1] / 2 + dx * sin + dy * cos, 0, original[1]))))
    return corners


def unrotate_box(box, angle: float, original: tuple[int, int], rotated: tuple[int, int]):
    xs, ys = zip(*unrotate_polygon(box, angle, original, rotated))
    return min(xs), min(ys), max(xs), max(ys)
