"""Measure extraction on real issues. Holds no content; write only to an ignored
directory. See `evaluate.sh`.

  evaluate.py page PDF N OUTDIR   one page (run in its own container for memory)
  evaluate.py report OUTDIR...    aggregate
  evaluate.py fonts OUTDIR PDF... per-font check over every page, rare fonts included
"""

import glob
import json
import os
import sys
import time
from collections import Counter, defaultdict

from azt_worker import legacy, quality
from azt_worker.extract import Config, _crop, _read_block, extract_page
from azt_worker.geometry import page_geometry
from azt_worker.pdf import open_pdf
from azt_worker.render import render_trimmed
from azt_worker.spans import Block, read_page


def peak_mb() -> float | None:
    try:
        with open("/sys/fs/cgroup/memory.peak") as f:
            return round(int(f.read()) / 2**20)
    except OSError:
        return None


def page(pdf: str, number: int, out: str) -> None:
    
    os.makedirs(out, exist_ok=True)
    started = time.monotonic()
    result = extract_page(pdf, number, Config(debug=True), source_sha256="evaluation")
    record = {"page": number, "seconds": round(time.monotonic() - started, 1), "peak_mb": peak_mb()}
    with open(f"{out}/page-{number:03d}.json", "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False)
    with open(f"{out}/run-{number:03d}.json", "w") as f:
        json.dump(record, f)

    # Per font: OCR every line separately, so a minority font is still measured.
    document = open_pdf(pdf)
    pdf_page = document[number - 1]
    geo = page_geometry(pdf_page)
    text = read_page(pdf_page, geo)
    canvas = render_trimmed(pdf_page, geo, 4.0, grayscale=True)
    scale = canvas.width / geo.size[0]
    lines = []
    for block in text.blocks:
        for line in block.lines:
            fonts = Counter(c.font for c in line.chars)
            font, count = fonts.most_common(1)[0]
            if not legacy.is_legacy_font(font) or count < 0.9 * len(line.chars) or line.angle:
                continue
            converted, _, _ = legacy.convert(line.runs())
            converted = quality.normalize(converted)
            seen = _read_block(_crop(canvas, scale, Block([line])), converted, 1, "hin+eng")
            lines.append({
                "font": legacy.font_key(font), "raw": "".join(t for _, t in line.runs()), "text": converted,
                "ocr": quality.normalize(seen.text), "conf": round(seen.conf, 1),
                "agreement": quality.agreement(converted, seen.text), "size": line.size,
                "bbox": [round(v, 2) for v in line.bbox],
            })
    with open(f"{out}/lines-{number:03d}.json", "w", encoding="utf-8") as f:
        json.dump(lines, f, ensure_ascii=False)
    print(json.dumps({**record, "regions": len(result["regions"]), "lines_checked": len(lines)}))


def fonts(out: str, pdfs: list[str], per_font: int = 40) -> None:
    """OCR up to `per_font` lines of every legacy font, spread over the issues.
    This is the evidence a font needs before it goes into VALIDATED_FONTS."""
    found = defaultdict(list)
    for pdf in pdfs:
        document = open_pdf(pdf)
        for index in range(len(document)):
            pdf_page = document[index]
            geo = page_geometry(pdf_page)
            for block in read_page(pdf_page, geo).blocks:
                for line in block.lines:
                    name, count = Counter(c.font for c in line.chars).most_common(1)[0]
                    if legacy.is_legacy_font(name) and count == len(line.chars) >= 8 and not line.angle:
                        found[legacy.font_key(name)].append((pdf, index + 1, line))
            pdf_page.close()
    open_pages: dict = {}
    records = []
    print(f"{'font':24}{'lines':>7}{'checked':>9}{'agree':>7}{'exact':>7}{'>=0.9':>7}{'invalid':>8}{'unmapped':>9}")
    for name in sorted(found):
        everything = found[name]
        sample = everything[:: max(len(everything) // per_font, 1)][:per_font]
        total = weighted = exact = good = invalid = missing = 0
        for pdf, number, line in sample:
            if (pdf, number) not in open_pages:
                document = open_pdf(pdf)
                pdf_page = document[number - 1]
                geo = page_geometry(pdf_page)
                image = render_trimmed(pdf_page, geo, 4.0, grayscale=True)
                open_pages.clear()
                open_pages[pdf, number] = (image, image.width / geo.size[0])
            image, scale = open_pages[pdf, number]
            table = {**legacy._BASE, **legacy._PER_FONT.get(name, {})}
            raw_text = "".join(t for _, t in line.runs())
            missing += sum(1 for c in raw_text if c not in table and not c.isspace())
            # convert with the candidate table even if the font is not validated yet
            text = quality.normalize(legacy._compose("".join(table.get(c, c) for c in raw_text)))
            seen = _read_block(_crop(image, scale, Block([line])), text, 1, "hin+eng")
            score = quality.agreement(text, seen.text)
            invalid += quality.invalid_sequences(text)
            records.append({"font": name, "pdf": pdf, "page": number, "raw": raw_text, "text": text,
                            "ocr": seen.text, "agreement": score, "bbox": list(line.bbox)})
            if score is not None:
                n = len(quality.comparison_key(text))
                total += n
                weighted += score * n
                exact += score == 1
                good += score >= 0.9
        agree = f"{weighted / total:.3f}" if total else "-"
        print(f"{name:24}{len(everything):>7}{len(sample):>9}{agree:>7}{exact:>7}{good:>7}{invalid:>8}{missing:>9}")
    with open(f"{out}/font-lines.json", "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False)


def report(dirs: list[str]) -> None:
    fonts = defaultdict(lambda: Counter())
    unmapped: Counter = Counter()
    chars: Counter = Counter()
    for directory in dirs:
        runs = [json.load(open(p)) for p in sorted(glob.glob(f"{directory}/run-*.json"))]
        seconds = [r["seconds"] for r in runs]
        methods: Counter = Counter()
        warnings: Counter = Counter()
        for path in sorted(glob.glob(f"{directory}/page-*.json")):
            result = json.load(open(path, encoding="utf-8"))
            warnings.update(w["code"] for w in result["warnings"])
            for region in result["regions"]:
                methods[f"{region['source']}/{region['method']}"] += 1
                warnings.update(region["warnings"])
                for name, count in region["fonts"].items():
                    if legacy.is_legacy_font(name):
                        chars[legacy.font_key(name)] += count
                for item in region["unmapped"]:
                    unmapped[legacy.font_key(item["font"]), item["char"]] += 1
        print(f"== {directory}: {len(runs)} pages, seconds min/mean/max "
              f"{min(seconds)}/{sum(seconds) / len(seconds):.1f}/{max(seconds)}, "
              f"peak MB max {max(r['peak_mb'] or 0 for r in runs)}")
        print("  per page", [(r["page"], r["seconds"], r["peak_mb"]) for r in runs])
        print("  regions", dict(methods))
        print("  warnings", dict(warnings))
        for path in glob.glob(f"{directory}/lines-*.json"):
            for line in json.load(open(path, encoding="utf-8")):
                f = fonts[line["font"]]
                f["lines"] += 1
                f["invalid"] += quality.invalid_sequences(line["text"])
                if line["agreement"] is None:
                    continue
                n = len(quality.comparison_key(line["text"]))
                f["compared"] += 1
                f["chars"] += n
                f["weighted"] += line["agreement"] * n
                f["ge90"] += line["agreement"] >= 0.9
                f["exact"] += line["agreement"] == 1
                if line["conf"] >= 80:
                    f["good_chars"] += n
                    f["good_weighted"] += line["agreement"] * n
    print(f"{'font':24}{'raw chars':>10}{'lines':>7}{'compared':>9}{'agree':>7}{'agree@ocr>=80':>15}"
          f"{'>=0.9':>7}{'exact':>7}{'invalid':>8}{'unmapped':>9}")
    for name in sorted(chars, key=chars.get, reverse=True):
        f = fonts[name]
        ratio = lambda a, b: f"{f[a] / f[b]:.3f}" if f[b] else "-"
        print(f"{name:24}{chars[name]:>10}{f['lines']:>7}{f['compared']:>9}{ratio('weighted', 'chars'):>7}"
              f"{ratio('good_weighted', 'good_chars'):>15}{f['ge90']:>7}{f['exact']:>7}{f['invalid']:>8}"
              f"{sum(v for (k, _), v in unmapped.items() if k == name):>9}")
    print("unmapped", [(k, c, hex(ord(c)), v) for (k, c), v in unmapped.most_common(40)])


if __name__ == "__main__":
    if sys.argv[1] == "page":
        page(sys.argv[2], int(sys.argv[3]), sys.argv[4])
    elif sys.argv[1] == "fonts":
        fonts(sys.argv[2], sys.argv[3:])
    else:
        report(sys.argv[2:])
