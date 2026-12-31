import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import type { Request, Response } from "express";
import multer from "multer";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { newImageName, toWebp } from "@/modules/media/store";

const MB = 1024 * 1024;
const limits = { photos: 10 * MB, voice: 25 * MB, clip: 60 * MB };
type FileField = keyof typeof limits;
const fieldError = (field: string, message: string) => new ApiError(
  "VALIDATION", undefined, message, [{ path: field, message }],
);
const fileLimits = (field = "") => fieldError(field, "फ़ाइल की संख्या या आकार सीमा से अधिक है।");

export async function withMultipart<T>(req: Request, res: Response, work: (files: Express.Multer.File[]) => Promise<T>) {
  if (!req.is("multipart/form-data")) throw new ApiError("VALIDATION", undefined, "फ़ॉर्म के ज़रिए जानकारी भेजें।");
  const maxBytes = 146 * MB;
  if (Number(req.header("content-length")) > maxBytes) throw fileLimits();

  const dir = await mkdtemp(join(tmpdir(), "azt-submission-"));
  const controller = new AbortController();
  const writes: Promise<unknown>[] = [];
  const parse = multer({
    limits: { fileSize: limits.clip + 1, files: 8, fields: 20, fieldSize: 48 * 1024, parts: 29, fieldNameSize: 40 },
    storage: {
      _handleFile(_req, file, done) {
        const path = join(dir, randomUUID());
        let size = 0;
        const limit = limits[file.fieldname as FileField];
        const bound = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            size += chunk.length;
            callback(null, size <= limit ? chunk : undefined);
          },
        });
        const writing = pipeline(file.stream, bound, createWriteStream(path, { mode: 0o600 }), { signal: controller.signal })
          .then(() => size > limit ? done(fileLimits(file.fieldname)) : done(null, { path, size }), done);
        writes.push(writing);
      },
      _removeFile(_req, _file, done) {
        // The request owns the whole directory, including incomplete files.
        done(null);
      },
    },
  }).fields([{ name: "photos", maxCount: 6 }, { name: "voice", maxCount: 1 }, { name: "clip", maxCount: 1 }]);

  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        cleanup();
        controller.abort();
        reject(new ApiError("VALIDATION", undefined, "अपलोड रुक गया।"));
      };
      let received = 0;
      const cleanup = () => {
        req.off("aborted", abort);
        req.off("data", count);
      };
      const count = (chunk: Buffer) => {
        received += chunk.length;
        if (received > maxBytes) {
          cleanup();
          controller.abort();
          reject(fileLimits());
        }
      };
      if (req.aborted) return abort();
      req.once("aborted", abort);
      req.on("data", count);
      parse(req, res, (error) => {
        cleanup();
        if (error) reject(error instanceof ApiError ? error : fileLimits(error.field));
        else resolve();
      });
    });
    return await work(Object.values(req.files ?? {}).flat());
  } finally {
    controller.abort();
    await Promise.allSettled(writes);
    await rm(dir, { force: true, recursive: true });
  }
}

const encoding = {
  "image/webp": "webp",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "video/mp4": "mp4",
};
type FileType = keyof typeof encoding;

function audioType(bytes: Buffer): FileType | undefined {
  const starts = (value: string) => bytes.subarray(0, value.length).toString("ascii") === value;
  if (starts("RIFF") && bytes.toString("ascii", 8, 16) === "WAVEfmt ") return "audio/wav";
  if (starts("OggS") && bytes[4] === 0 && ["OpusHead", "\x01vorbis", "Speex   "].some((mark) => bytes.includes(mark, 27))) return "audio/ogg";
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
      && bytes.includes(Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]))) return "audio/webm";
  if (bytes.length >= 10 && starts("ID3") && bytes[3] >= 2 && bytes[3] <= 4 && bytes.subarray(6, 10).every((b) => b < 128)) return "audio/mpeg";
  if (bytes.length >= 4 && bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2
      && (bytes[1] & 0x18) !== 8 && (bytes[2] & 0xf0) !== 0xf0 && (bytes[2] & 0x0c) !== 0x0c) return "audio/mpeg";
}

function mp4Type(bytes: Buffer): FileType | undefined {
  if (bytes.length < 16 || bytes.toString("ascii", 4, 8) !== "ftyp") return;
  const size = bytes.readUInt32BE(0);
  if (size < 16 || size > bytes.length || size % 4 !== 0) return;
  const major = bytes.toString("ascii", 8, 12);
  const brands = [major, ...bytes.toString("ascii", 16, size).match(/.{4}/g) ?? []];
  if (brands.includes("M4A ") || brands.includes("M4B ")) return "audio/mp4";
  if (brands.some((brand) => /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(brand))) return "video/mp4";
}

async function fileType(file: Express.Multer.File, photoPermission: boolean) {
  if (file.fieldname === "photos") {
    if (!photoPermission) throw fieldError("photoPermission", "तस्वीरों की अनुमति की पुष्टि करें।");
    const picture = await toWebp(await readFile(file.path)).catch(() => {
      throw fieldError("photos", "10 MB तक की JPEG, PNG या WebP तस्वीर चुनें।");
    });
    await writeFile(file.path, picture);
    return "image/webp";
  }
  const handle = await open(file.path);
  const bytes = await handle.read({ buffer: Buffer.alloc(4096) }).finally(() => handle.close());
  const header = bytes.buffer.subarray(0, bytes.bytesRead);
  const type = file.fieldname === "voice" ? audioType(header) ?? mp4Type(header) : mp4Type(header);
  if (type?.startsWith(file.fieldname === "voice" ? "audio/" : "video/")) return type;
  throw fieldError(file.fieldname, file.fieldname === "voice" ? "सही आवाज़ की फ़ाइल चुनें।" : "MP4 वीडियो चुनें।");
}

export type StoredFile = { storageKey: string; contentType: FileType; size: number };

export async function prepareFiles(files: Express.Multer.File[], photoPermission: boolean) {
  const prepared = [];
  for (const file of files) {
    const contentType = await fileType(file, photoPermission);
    const { size } = await stat(file.path);
    prepared.push({ path: file.path, storageKey: `submissions/${randomUUID()}`, contentType, size });
  }
  return prepared;
}

export async function storeFiles(files: Awaited<ReturnType<typeof prepareFiles>>, attempted: string[]) {
  for (const { path, storageKey, contentType, size } of files) {
    attempted.push(storageKey);
    const body = createReadStream(path);
    try {
      await s3Client.send(new PutObjectCommand({
        Bucket, Key: storageKey, Body: body, ContentLength: size, ContentType: contentType,
      }));
    } catch {
      throw new ApiError("INTERNAL", undefined, "फ़ाइल सहेजी नहीं जा सकी। फिर कोशिश करें।");
    } finally {
      body.destroy();
    }
  }
}

export async function deleteFiles(keys: string[]) {
  if (!keys.length) return;
  const result = await s3Client.send(new DeleteObjectsCommand({
    Bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
  }));
  if (result.Errors?.length) throw new ApiError("INTERNAL", undefined, "फ़ाइलें हटाई नहीं जा सकीं।");
}

export async function copyStoryPhotos(photos: { storageKey: string }[], names: string[]) {
  for (const photo of photos) {
    const name = newImageName();
    names.push(name);
    try {
      await s3Client.send(new CopyObjectCommand({
        Bucket, Key: `media/${name}`, CopySource: `${Bucket}/${photo.storageKey}`,
      }));
    } catch {
      throw new ApiError("INTERNAL", undefined, "तस्वीर मसौदे में नहीं जोड़ी जा सकी।");
    }
  }
}

export async function sendAttachment(req: Request, res: Response, file: { storageKey: string; contentType: string; size: number }) {
  const type = file.contentType as FileType;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Type": type,
    "Accept-Ranges": "bytes",
  };
  const disposition = type.startsWith("image/") ? undefined : `attachment; filename="file.${encoding[type]}"`;
  if (req.method === "HEAD") {
    if (disposition) res.set("Content-Disposition", disposition);
    return void res.set(headers).set("Content-Length", String(file.size)).end();
  }

  // A single byte range supports seeking in the voice player.
  const range = req.header("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
    return void res.status(416).set(headers).set("Content-Range", `bytes */${file.size}`).end();
  }
  const object = await s3Client.send(new GetObjectCommand({ Bucket, Key: file.storageKey, Range: range }))
    .catch((error: Error) => {
      if (["NoSuchKey", "NotFound", "AccessDenied"].includes(error.name)) throw new ApiError("NOT_FOUND");
      if (error.name === "InvalidRange" || error.name === "RequestedRangeNotSatisfiable") return null;
      throw new ApiError("INTERNAL", undefined, "फ़ाइल खुल नहीं सकी।");
    });
  if (!object) return void res.status(416).set(headers).set("Content-Range", `bytes */${file.size}`).end();
  res.set(headers).set("Content-Length", String(object.ContentLength ?? file.size));
  if (disposition) res.set("Content-Disposition", disposition);
  if (object.ContentRange) res.status(206).set("Content-Range", object.ContentRange);
  await pipeline(object.Body as Readable, res).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw new ApiError("INTERNAL");
  });
}
