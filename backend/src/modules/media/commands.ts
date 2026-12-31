import { recordMediaChange } from "@/modules/distribution/commands";
import { createHash, randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { CommandContext, runCommand, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import type { SessionInfo } from "@/modules/auth/session";
import { imageUrl, newImageName, toWebp } from "./store";
import { imageInput, mediaActionInput, mediaEditInput } from "./schemas";
import { publicAsset, staffAsset } from "./queries";

export const MAX_MEDIA_BYTES = 60 * 1024 * 1024;
export const mediaTypes = {
  webp: "image/webp", mp4: "video/mp4", vtt: "text/vtt; charset=utf-8", pdf: "application/pdf",
};

export const invalidMedia = () => new ApiError("VALIDATION", "Unsupported or oversized file", "फ़ाइल का प्रकार या आकार सही नहीं है");

async function readBytes(body: unknown, format: string) {
  if (format === "image") return { bytes: await toWebp(imageInput.parse(body)), extension: "webp", kind: "IMAGE" } as const;
  if (!Buffer.isBuffer(body) || !body.length || body.length > MAX_MEDIA_BYTES) throw invalidMedia();
  if (format === "video" && body.subarray(4, 8).equals(Buffer.from("ftyp"))) {
    return { bytes: body, extension: "mp4", kind: "VIDEO" } as const;
  }
  if (format === "subtitles" && body.length <= 1024 * 1024) {
    const decoded = new TextDecoder("utf-8", { fatal: true });
    let value = "";
    try { value = decoded.decode(body); } catch { throw invalidMedia(); }
    if (/^WEBVTT(?:[ \t][^\r\n]*)?\r?\n/.test(value) && !value.includes("\0")) {
      return { bytes: Buffer.from(value), extension: "vtt", kind: "SUBTITLE" } as const;
    }
  }
  if (format === "evidence" && body.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    return { bytes: body, extension: "pdf", kind: "EVIDENCE" } as const;
  }
  throw invalidMedia();
}

async function lockAsset(tx: Tx, name: string, expected: number) {
  await tx.$queryRaw`SELECT "name" FROM "MediaAsset" WHERE "name" = ${name} FOR UPDATE`;
  const asset = await tx.mediaAsset.findUnique({ where: { name } });
  if (!asset) throw new ApiError("NOT_FOUND");
  if (asset.version !== expected) throw new ApiError("CONFLICT", undefined, undefined, { currentVersion: asset.version });
  if (asset.revokedAt) throw new ApiError("ILLEGAL_TRANSITION", "Media was revoked", "मीडिया वापस लिया जा चुका है");
  return asset;
}

export async function uploadAsset(
  session: SessionInfo, body: unknown, format: string, ctx: CommandContext, library?: { replace?: { name: string; expectedVersion: number } },
) {
  const { bytes, extension, kind } = await readBytes(body, format);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const replace = library?.replace;
  const action = replace ? "media.replace" : "media.upload";
  let objectName: string | undefined;
  try {
    return await runCommand({
      name: action, actorId: session.user.id, input: { hash, kind, replace }, ctx, timeout: 120_000,
      authorize: async (tx) => {
        if (library) await authorizeStaff(tx, session, "site.manage");
        await authorizeStaff(tx, session, "media.upload");
      },
    }, async (tx) => {
      const previous = replace && await lockAsset(tx, replace.name, replace.expectedVersion);
      if (previous && previous.kind !== kind) throw invalidMedia();
      objectName = extension === "webp" ? newImageName() : `${randomUUID()}.${extension}`;
      const name = previous ? previous.name : objectName;
      await s3Client.send(new PutObjectCommand({ Bucket, Key: `media/${objectName}`, Body: bytes, ContentType: mediaTypes[extension] }));
      const createdAt = clock.now();
      const asset = previous
        ? await tx.mediaAsset.update({ where: { name }, data: { objectName, version: { increment: 1 } } })
        : await tx.mediaAsset.create({ data: { name, objectName, kind, createdAt } });
      await tx.mediaVersion.create({ data: { objectName, assetName: name, size: bytes.length, createdAt } });
      if (previous && asset.kind === "IMAGE" && publicAsset(asset)) await recordMediaChange(tx, name, "UPDATE");
      return { result: { url: imageUrl(name), data: staffAsset(asset) }, audit: { action, resourceType: "Media", resourceId: name } };
    });
  } catch (error) {
    if (objectName) await s3Client.send(new DeleteObjectCommand({ Bucket, Key: `media/${objectName}` })).catch(() => undefined);
    throw error;
  }
}

export async function storeImage(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { url } = await uploadAsset(session, body, "image", ctx);
  return { url, data: { url } };
}

export function updateAsset(session: SessionInfo, name: string, operation: "edit" | "archive" | "restore" | "revoke", body: unknown, ctx: CommandContext) {
  const action = `media.${operation}`;
  return runCommand({
    name: action, actorId: session.user.id, input: { name, body }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "site.manage"),
  }, async (tx) => {
    const edit = operation === "edit" ? mediaEditInput.parse(body) : undefined;
    const { expectedVersion } = edit ?? mediaActionInput.parse(body);
    const current = await lockAsset(tx, name, expectedVersion);
    const now = clock.now();
    if ((operation === "archive" && current.archivedAt) || (operation === "restore" && !current.archivedAt)) throw new ApiError("ILLEGAL_TRANSITION");
    const { expectedVersion: _expected, tagIds, rightsExpiresAt, ...metadata } = edit ?? {};
    const tags = [...new Set(tagIds)];
    if (tags.length && (await tx.tag.count({ where: { id: { in: tags } } })) !== tags.length) {
      throw new ApiError("VALIDATION", "Unknown media tag", "सही टैग चुनें", [{ path: "tagIds", message: "सही टैग चुनें" }]);
    }
    const data = operation === "archive" ? { archivedAt: now }
      : operation === "restore" ? { archivedAt: null }
        : operation === "revoke" ? { revokedAt: now }
          : { ...metadata, rightsExpiresAt: rightsExpiresAt ? new Date(rightsExpiresAt) : null,
            tags: { set: tags.map((id) => ({ id })) } };
    const asset = await tx.mediaAsset.update({ where: { name }, data: { ...data, version: { increment: 1 } } });
    if (asset.kind === "IMAGE") {
      const wasPublic = !!publicAsset(current, now);
      const isPublic = !!publicAsset(asset, now);
      if (operation === "revoke" || (wasPublic && !isPublic)) {
        await recordMediaChange(tx, name, "RIGHTS_REVOKED");
      } else if (isPublic && (!wasPublic || current.rightsExpiresAt?.getTime() !== asset.rightsExpiresAt?.getTime())) {
        await recordMediaChange(tx, name, "UPDATE");
      }
    }
    return { result: staffAsset(asset), audit: { action, resourceType: "Media", resourceId: name } };
  });
}
