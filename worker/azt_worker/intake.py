"""Quarantined source validation. Archive members are never extracted by path."""

import csv
import io
import json
import os
import socket
import stat
import struct
import unicodedata
import zipfile

from .errors import WorkerError

CHUNK = 256 * 1024
PDF_LIMIT = 500 * 1024 * 1024
TEXT_LIMIT = 5 * 1024 * 1024
ARCHIVE_TOTAL = 768 * 1024 * 1024
ARCHIVE_ENTRIES = 400
ARCHIVE_RATIO = 200
FIELDS = ("storyId", "headline", "byline", "textPath", "pageLabels", "frameOrder", "caption", "assetIds")
PICTURES = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def scan(path, socket_path, required=False):
    if not socket_path:
        return "UNAVAILABLE" if required else "NOT_SCANNED"
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(30)
            client.connect(socket_path)
            client.sendall(b"zINSTREAM\0")
            with open(path, "rb") as source:
                while chunk := source.read(CHUNK):
                    client.sendall(struct.pack("!I", len(chunk)) + chunk)
            client.sendall(b"\0" * 4)
            response = b""
            while len(response) < 1024 and not response.endswith(b"\0"):
                chunk = client.recv(1024 - len(response))
                if not chunk:
                    break
                response += chunk
    except OSError:
        return "UNAVAILABLE"
    if response.endswith(b" FOUND\0"):
        return "INFECTED"
    return "CLEAN" if response == b"stream: OK\0" else "UNAVAILABLE"


def source_signature(path, kind):
    with open(path, "rb") as source:
        head = source.read(8)
    if kind == "QUARK":
        return head[2:8] in (b"IIXPR3", b"MMXPR3")
    if kind == "BUNDLE":
        return head.startswith(b"PK\x03\x04")
    return kind == "TEXT" or head.startswith(b"%PDF-")


def read_text(stream):
    data = stream.read(TEXT_LIMIT + 1)
    if len(data) > TEXT_LIMIT:
        raise WorkerError("TEXT_EXPORT_INVALID", "text export exceeds the evidence limit")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise WorkerError("TEXT_EXPORT_INVALID", "text export is not UTF-8") from error
    if any(ord(c) < 32 and c not in "\r\n\t" for c in text) or not text.strip():
        raise WorkerError("TEXT_EXPORT_INVALID", "text export needs nonempty UTF-8 text")
    return unicodedata.normalize("NFC", text)


def _safe_name(name):
    return (0 < len(name) <= 240 and not any(c in name for c in "\\:\0")
            and all(part not in ("", ".", "..") for part in name.rstrip("/").split("/"))
            and all(ord(c) >= 32 for c in name))


def _extensions(path):
    return os.path.splitext(path)[1].lower()


def _manifest(raw, extension, names):
    if extension == ".csv":
        reader = csv.DictReader(io.StringIO(raw, newline=""), strict=True)
        if not reader.fieldnames or set(reader.fieldnames) != set(FIELDS) or len(reader.fieldnames) != len(FIELDS):
            return [], [(1, "स्तंभों के नाम नमूने जैसे रखें।")]
        try:
            rows = [(reader.line_num, row) for row in reader]
        except csv.Error:
            return [], [(reader.line_num, "CSV की पंक्ति पढ़ी नहीं जा सकी।")]
    else:
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as error:
            return [], [(error.lineno, "JSON की बनावट गलत है।")]
        if not isinstance(parsed, list):
            return [], [(1, "JSON में ख़बरों की सूची रखें।")]
        rows = list(enumerate(parsed, 1))
    if len(rows) > 1000:
        return [], [(1, "सूची में बहुत अधिक पंक्तियाँ हैं।")]
    errors, valid, ids = [], [], set()
    for line, row in rows:
        def fail(message):
            errors.append((line, message))

        if not isinstance(row, dict) or set(row) != set(FIELDS):
            fail("सभी स्तंभ नमूने के अनुसार भरें।")
            continue
        for key, limit in (("storyId", 120), ("headline", 500), ("byline", 200), ("caption", 1000), ("textPath", 240)):
            if not isinstance(row[key], str) or len(row[key]) > limit:
                fail(f"{key} में छोटा पाठ भरें।")
        if any(i == line for i, _ in errors):
            continue
        story = row["storyId"].strip()
        if not story or story in ids or not row["headline"].strip():
            fail("अलग ख़बर आईडी और शीर्षक भरें।")
        ids.add(story)
        path = row["textPath"]
        if path and (path not in names or _extensions(path) != ".txt"):
            fail("पाठ की TXT फ़ाइल ZIP में नहीं मिली।")
        for key in ("pageLabels", "assetIds"):
            if extension == ".csv":
                row[key] = [part.strip() for part in row[key].split("|") if part.strip()]
            values = row[key]
            if not isinstance(values, list) or len(values) > 200 or any(not isinstance(v, str) or not v.strip() or len(v) > 240 for v in values):
                fail(f"{key} की सूची गलत है।")
            elif key == "pageLabels" and not values:
                fail("कम से कम एक छपा पृष्ठ भरें।")
            elif key == "assetIds" and any(v not in names or _extensions(v) not in PICTURES for v in values):
                fail("तस्वीर की फ़ाइल ZIP में नहीं मिली।")
        frame = row["frameOrder"]
        if extension == ".csv" and frame.isdecimal() and len(frame) <= 6:
            frame = int(frame)
        if type(frame) is not int or not 1 <= frame <= 100_000:
            fail("फ़्रेम क्रम के लिए धनात्मक पूर्ण संख्या भरें।")
        row["frameOrder"] = frame
        row["storyId"] = story
        valid.append(row)
    return valid, errors or ([] if rows else [(1, "कम से कम एक ख़बर भरें।")])


def bundle(path, pdf_path):
    """Check paths, types and quotas before streaming any payload out."""
    try:
        with zipfile.ZipFile(path) as archive:
            entries = archive.infolist()
            names, files, total = set(), {}, 0
            if len(entries) > ARCHIVE_ENTRIES:
                raise WorkerError("BUNDLE_LIMIT", "too many ZIP entries")
            for entry in entries:
                name = entry.orig_filename
                mode = stat.S_IFMT(entry.external_attr >> 16)
                if (not _safe_name(name) or name.casefold() in names or entry.flag_bits & 1
                        or mode not in (0, stat.S_IFREG, stat.S_IFDIR)
                        or mode == stat.S_IFDIR and not entry.is_dir()):
                    raise WorkerError("BUNDLE_ENTRY", "invalid ZIP member")
                names.add(name.casefold())
                if entry.is_dir():
                    continue
                ext = _extensions(name)
                if ext not in PICTURES | {".pdf", ".txt", ".csv", ".json"}:
                    raise WorkerError("BUNDLE_ENTRY", "unsupported ZIP member type")
                total += entry.file_size
                if (total > ARCHIVE_TOTAL or entry.file_size / max(1, entry.compress_size) > ARCHIVE_RATIO
                        or entry.file_size > (PDF_LIMIT if ext == ".pdf" else TEXT_LIMIT if ext in {".txt", ".csv", ".json"} else 50 * 1024 * 1024)):
                    raise WorkerError("BUNDLE_LIMIT", "ZIP exceeds expansion limits")
                files[name] = entry
            pdfs = [n for n in files if _extensions(n) == ".pdf"]
            lists = [n for n in files if _extensions(n) in {".csv", ".json"}]
            if len(pdfs) != 1 or len(lists) != 1:
                raise WorkerError("BUNDLE_CONTENTS", "ZIP needs one PDF and one manifest")
            with archive.open(files[lists[0]]) as stream:
                rows, errors = _manifest(read_text(stream), _extensions(lists[0]), files)
            if errors:
                return [], errors
            used_text = {row["textPath"] for row in rows if row["textPath"]}
            texts = {}
            for name, entry in files.items():
                if name in (pdfs[0], lists[0]):
                    continue
                with archive.open(entry) as stream:
                    head = stream.peek(8)[:8]
                    if head.startswith((b"PK\x03\x04", b"PK\x05\x06", b"7z\xbc\xaf\x27\x1c", b"Rar!")):
                        raise WorkerError("BUNDLE_ENTRY", "nested archive")
                    if name in used_text:
                        texts[name] = read_text(stream)[:4000]
                    elif _extensions(name) == ".txt":
                        read_text(stream)
                    else:
                        if not head.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"RIFF", b"II*\0", b"MM\0*")):
                            raise WorkerError("BUNDLE_ENTRY", "photo signature does not match an image")
                        while stream.read(CHUNK):
                            pass
            with archive.open(files[pdfs[0]]) as stream:
                if not stream.peek(5).startswith(b"%PDF-"):
                    raise WorkerError("BUNDLE_ENTRY", "PDF signature does not match")
                with open(pdf_path, "wb") as destination:
                    while chunk := stream.read(CHUNK):
                        destination.write(chunk)
            return [row | {"text": texts.get(row["textPath"], "")} for row in rows], []
    except (OSError, UnicodeError, ValueError, RuntimeError, NotImplementedError, zipfile.BadZipFile, csv.Error) as error:
        raise WorkerError("BUNDLE_INVALID", "cannot validate ZIP or manifest") from error
