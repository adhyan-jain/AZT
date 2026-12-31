"""Intake validation and evaluator tests requiring only the Python standard library."""

import io
import json
import stat
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

from azt_worker.errors import WorkerError
from azt_worker.evaluation import evaluate
from azt_worker.intake import bundle, read_text, scan, source_signature


class IntakeTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.source = self.root / "source.zip"
        self.output = self.root / "paper.pdf"

    def write_zip(self, *entries):
        with zipfile.ZipFile(self.source, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, contents in entries:
                archive.writestr(name, contents)

    def test_quark_signature_checks_both_byte_orders_without_conversion(self):
        for signature in (b"IIXPR3", b"MMXPR3"):
            self.source.write_bytes(b"\0\0" + signature + b"sample")
            self.assertTrue(source_signature(self.source, "QUARK"))
            self.assertFalse(source_signature(self.source, "BUNDLE"))
        self.source.write_bytes(b"\0\0IIXPR2")
        self.assertFalse(source_signature(self.source, "QUARK"))

    def test_validation_without_a_scanner_has_honest_states(self):
        self.assertEqual(scan(self.source, None), "NOT_SCANNED")
        self.assertEqual(scan(self.source, None, required=True), "UNAVAILABLE")

    def test_valid_bundle_and_utf8_evidence(self):
        row = {"storyId": "a", "headline": "नया बाजार", "byline": "", "textPath": "copy.txt",
               "pageLabels": ["1"], "frameOrder": 1, "caption": "", "assetIds": []}
        self.write_zip(("paper.pdf", b"%PDF-sample"), ("manifest.json", json.dumps([row])),
                       ("copy.txt", "नगर का नया बाजार"))
        rows, errors = bundle(self.source, self.output)
        self.assertEqual(errors, [])
        self.assertEqual(rows, [row | {"text": "नगर का नया बाजार"}])
        self.assertEqual(self.output.read_bytes(), b"%PDF-sample")
        self.assertEqual(read_text(io.BytesIO("पाठ".encode())), "पाठ")

    def test_manifest_reports_wrong_rows_before_making_pdf_available(self):
        self.write_zip(("paper.pdf", b"%PDF-sample"), ("manifest.json", "[{}, {}]"))
        self.assertEqual([number for number, _ in bundle(self.source, self.output)[1]], [1, 2])
        self.assertFalse(self.output.exists())

    def test_traversal_links_nested_archives_and_expansion_are_rejected(self):
        symlink = zipfile.ZipInfo("linked.txt")
        symlink.create_system = 3
        symlink.external_attr = (stat.S_IFLNK | 0o777) << 16
        row = {"storyId": "a", "headline": "नया बाजार", "byline": "", "textPath": "",
               "pageLabels": ["1"], "frameOrder": 1, "caption": "", "assetIds": []}
        base = (("manifest.json", json.dumps([row])), ("paper.pdf", b"%PDF-sample"))
        for name, data, code in (
            ("../path.jpg", b"bad", "BUNDLE_ENTRY"),
            (symlink, b"somewhere", "BUNDLE_ENTRY"),
            ("nested.jpg", b"PK\x03\x04bad", "BUNDLE_ENTRY"),
            ("large.txt", b"x" * 100_000, "BUNDLE_LIMIT"),
        ):
            with self.subTest(name=name):
                self.write_zip((name, data), *base)
                with self.assertRaises(WorkerError) as error:
                    bundle(self.source, self.output)
                self.assertEqual(error.exception.code, code)
                self.assertFalse(self.output.exists())


class EvaluationTests(unittest.TestCase):
    def test_report_has_counts_examples_and_synthetic_provenance(self):
        head = {"page": 1, "bbox": [.1, .1, .4, .2]}
        tail = {"page": 2, "bbox": [.1, .1, .5, .4]}
        photo = {"page": 1, "bbox": [.5, .3, .9, .8]}
        labels = {"synthetic": True, "stories": [{
            "id": "a", "regions": [head, tail], "photos": [photo], "text": "नगर में बाजार",
            "names": ["नगर"], "numbers": ["23"],
        }], "ads": [{"page": 3, "bbox": [.2, .2, .8, .8]}]}
        result = {"items": [{"kind": "STORY", "blocks": [
            head | {"role": "HEADLINE", "text": "नगर में बाजार 23"},
            photo | {"role": "IMAGE", "text": ""},
        ]}]}
        report = evaluate(labels, result)
        self.assertTrue(report["synthetic"])
        expected = {"storyPrecision": (1, 1), "storyRecall": (1, 1), "wrongMerges": (0, 1),
                    "wrongSplits": (0, 1), "continuationAccuracy": (0, 1), "exactNames": (1, 1),
                    "exactNumbers": (1, 1), "photoPairing": (1, 1), "adLeakage": (0, 1),
                    "unassignedContent": (1, 2), "hindiCharacterErrorRate": (0, 11)}
        for name, pair in expected.items():
            metric = report["metrics"][name]
            self.assertEqual((metric["numerator"], metric["denominator"]), pair, name)
        self.assertEqual(report["failureExamples"]["continuationAccuracy"], ["a"])
