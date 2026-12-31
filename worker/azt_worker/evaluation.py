"""Evaluate candidate geometry and transcription against hand labels."""

import re
import unicodedata

from .errors import WorkerError


def _key(value):
    return " ".join(unicodedata.normalize("NFC", value or "").casefold().split())


def _box(value):
    return (isinstance(value, list) and len(value) == 4
            and all(type(v) in (int, float) and 0 <= v <= 1 for v in value)
            and value[0] < value[2] and value[1] < value[3])


def _hit(label, block):
    if label["page"] != block.get("page") or not _box(block.get("bbox")):
        return False
    a, b = label["bbox"], block["bbox"]
    intersection = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    smaller = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    return intersection >= .55 * smaller


def _hindi(text):
    return "".join(c for c in _key(text) if "\u0900" <= c <= "\u097f")


def _distance(a, b):
    if len(a) < len(b):
        return _distance(b, a)
    previous = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        current = [i]
        for j, y in enumerate(b, 1):
            current.append(min(previous[j] + 1, current[-1] + 1, previous[j - 1] + (x != y)))
        previous = current
    return previous[-1]


def evaluate(labels, result):
    stories = labels.get("stories")
    ads = labels.get("ads", [])
    items = result.get("items")
    if not isinstance(labels.get("synthetic"), bool) or not all(isinstance(rows, list) for rows in (stories, ads, items)):
        raise WorkerError("BAD_LABELS", "expected synthetic, stories, ads and result items")
    if any(not isinstance(s, dict) or not s.get("id") or not isinstance(s.get("regions"), list) or not s["regions"]
           for s in stories):
        raise WorkerError("BAD_LABELS", "each story needs an id and at least one source region")
    regions = [r for s in stories for r in s["regions"] + s.get("photos", [])] + ads
    if any(not isinstance(r, dict) or type(r.get("page")) is not int or r["page"] < 1 or not _box(r.get("bbox"))
           for r in regions):
        raise WorkerError("BAD_LABELS", "each region needs a page and a normalized bbox")

    actual = [i for i in items if i.get("kind") == "STORY" and not i.get("excluded")]
    counts = {}
    examples = {}

    def metric(name, numerator, denominator, failures):
        counts[name] = {"numerator": numerator, "denominator": denominator,
                        "value": numerator / denominator if denominator else None}
        examples[name] = failures[:20]

    index = {(s, i): sum(any(_hit(r, b) for b in item["blocks"] if b["role"] != "IMAGE")
                         for r in story["regions"])
             for s, story in enumerate(stories) for i, item in enumerate(actual)}
    edges = sorted(((score, s, i) for (s, i), score in index.items() if score), reverse=True)
    matched, used = {}, set()
    for score, s, i in edges:
        if s not in matched and i not in used and score * 2 >= len(stories[s]["regions"]):
            matched[s] = i
            used.add(i)
    missing = [s["id"] for n, s in enumerate(stories) if n not in matched]
    extra = [i + 1 for i in range(len(actual)) if i not in used]
    metric("storyPrecision", len(used), len(actual), extra)
    metric("storyRecall", len(matched), len(stories), missing)
    merges = [i + 1 for i in range(len(actual)) if sum(bool(index[s, i]) for s in range(len(stories))) > 1]
    splits = [story["id"] for s, story in enumerate(stories)
              if sum(bool(index[s, i]) for i in range(len(actual))) > 1]
    metric("wrongMerges", len(merges), len(actual), merges)
    metric("wrongSplits", len(splits), len(stories), splits)
    continuation = []
    names = []
    numbers = []
    photos = []
    unassigned = []
    reference_chars, edits, cer_failures = 0, 0, []
    for s, story in enumerate(stories):
        blocks = actual[matched[s]]["blocks"] if s in matched else []
        text = " ".join(b["text"] for b in blocks if b["role"] != "IMAGE")
        expected_pages = {r["page"] for r in story["regions"]}
        actual_pages = {b["page"] for b in blocks if b["role"] != "IMAGE"}
        if len(expected_pages) > 1 or len(actual_pages) > 1:
            continuation.append((expected_pages == actual_pages, story["id"]))
        if "text" in story:
            reference = _hindi(story["text"])
            delta = _distance(reference, _hindi(text))
            reference_chars += len(reference)
            edits += delta
            if delta:
                cer_failures.append({"id": story["id"], "edits": delta, "characters": len(reference)})
        for key, checks in (("names", names), ("numbers", numbers)):
            for term in story.get(key, []):
                pattern = rf"(?<![\w\u0900-\u097f]){re.escape(_key(term))}(?![\w\u0900-\u097f])"
                checks.append((bool(re.search(pattern, _key(text))), {"id": story["id"], "text": term}))
        for r in story.get("photos", []):
            photos.append((any(_hit(r, b) for b in blocks if b["role"] == "IMAGE"), {"id": story["id"], **r}))
        for r in story["regions"]:
            unassigned.append((not any(_hit(r, b) for item in actual for b in item["blocks"] if b["role"] != "IMAGE"),
                               {"id": story["id"], **r}))
    ad_hits = [(any(_hit(r, b) for i in actual for b in i["blocks"]), r) for r in ads]
    for name, checks in (("continuationAccuracy", continuation), ("exactNames", names),
                         ("exactNumbers", numbers), ("photoPairing", photos), ("adLeakage", ad_hits),
                         ("unassignedContent", unassigned)):
        failures = [entry for hit, entry in checks if hit == (name in ("adLeakage", "unassignedContent"))]
        metric(name, sum(hit for hit, _ in checks), len(checks), failures)
    metric("hindiCharacterErrorRate", edits, reference_chars, cer_failures)
    return {"synthetic": labels["synthetic"], "metrics": counts, "failureExamples": examples}
