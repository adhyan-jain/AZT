import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";

/** Pictures readers may see, under `media/`. Served by ./routes. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);

export const notAnImage = () =>
  new ApiError("VALIDATION", "Send a JPEG, PNG or WebP picture of up to 15 MB", "15 MB तक की JPEG, PNG या WebP तस्वीर भेजें");

/** Decodes and re-encodes, so nothing but pixels survives: no EXIF, no payload. */
export async function toWebp(input: Buffer) {
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000 });
    if (!FORMATS.has((await image.metadata()).format ?? "")) throw notAnImage();
    return await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  } catch {
    throw notAnImage();
  }
}

export const newImageName = () => `${randomUUID()}.webp`;
export const imageUrl = (name: string) => `/api/media/${name}`;

export const putImage = (name: string, webp: Buffer) =>
  s3Client.send(new PutObjectCommand({ Bucket, Key: `media/${name}`, Body: webp, ContentType: "image/webp" }));

export const deleteImage = (name: string) => s3Client.send(new DeleteObjectCommand({ Bucket, Key: `media/${name}` }));
