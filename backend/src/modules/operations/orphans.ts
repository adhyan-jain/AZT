import { DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { dayAfter } from "./settings";
import { mediaName } from "./schemas";

type Orphan = { name: string; createdAt: Date };
const cutoff = () => dayAfter(clock.now(), -7);
const storageOptions = () => ({ abortSignal: AbortSignal.timeout(10_000) });

const unreferenced = (key: Prisma.Sql) => Prisma.sql`
  NOT EXISTS (SELECT 1 FROM "Gallery" g WHERE g."coverName" = ${key})
  AND NOT EXISTS (SELECT 1 FROM "GalleryItem" g WHERE g."assetName" = ${key})
  AND NOT EXISTS (SELECT 1 FROM "TimelineEntry" t WHERE ${key} IN (t."pictureName", t."evidenceName") OR strpos(t.text, ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "TeamMember" t WHERE t."photoName" = ${key} OR strpos(t.bio, ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "VideoItem" v WHERE ${key} IN (v."fileName", v."posterName", v."subtitlesName"))
  AND NOT EXISTS (SELECT 1 FROM "Article" s WHERE strpos(coalesce(s."featuredImage", '') || ' ' || coalesce(s.content, ''), ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "ArticleRevision" r WHERE strpos(coalesce(r."featuredImage", '') || ' ' || coalesce(r.content, ''), ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "SiteRevision" r WHERE strpos(r.payload::text, ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "Edition" e WHERE strpos(coalesce(e."coverImage", '') || ' ' || coalesce(e."pdfUrl", ''), ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "DirectoryRelease" d WHERE strpos(d."pdfUrl", ${key}) > 0)
  AND NOT EXISTS (SELECT 1 FROM "Event" e WHERE strpos(e.body, ${key}) > 0)
`;

async function candidates(db: Tx, name: string | null, after: string | null) {
  const olderThan = cutoff();
  return db.$queryRaw<Orphan[]>`
    SELECT a.name, a."createdAt" FROM "MediaAsset" a
    WHERE a."purgedAt" IS NULL AND a."createdAt" < ${olderThan}
      AND (${name}::text IS NULL OR a.name = ${name})
      AND (${after}::text IS NULL OR a.name > ${after})
      AND NOT EXISTS (SELECT 1 FROM "MediaVersion" v WHERE v."assetName" = a.name AND v."createdAt" >= ${olderThan})
      AND NOT EXISTS (
        SELECT 1 FROM (
          SELECT a.name AS key UNION SELECT a."objectName" UNION SELECT v."objectName" FROM "MediaVersion" v WHERE v."assetName" = a.name
        ) keys WHERE NOT (${unreferenced(Prisma.sql`keys.key`)})
      )
    ORDER BY a.name LIMIT 51`;
}

async function untracked(db: Tx, names: string[]) {
  if (!names.length) return new Set<string>();
  const rows = await db.$queryRaw<{ name: string }[]>`
    SELECT n.name FROM unnest(ARRAY[${Prisma.join(names)}]::text[]) AS n(name)
    WHERE NOT EXISTS (SELECT 1 FROM "MediaAsset" a WHERE n.name IN (a.name, a."objectName"))
      AND NOT EXISTS (SELECT 1 FROM "MediaVersion" v WHERE v."objectName" = n.name)
      AND ${unreferenced(Prisma.sql`n.name`)}`;
  return new Set(rows.map(({ name }) => name));
}

export async function orphanReport(db: Tx, after: string | null) {
  if (after?.startsWith("storage")) {
    const previous = after.slice("storage:".length);
    const page = await s3Client.send(new ListObjectsV2Command({ Bucket, Prefix: "media/", MaxKeys: 50,
      StartAfter: previous ? `media/${previous}` : undefined }), storageOptions());
    const objects = page.Contents ?? [];
    const old = objects.flatMap(({ Key, LastModified }) => {
      const name = Key?.slice("media/".length);
      return name && LastModified && LastModified < cutoff() && mediaName.safeParse(name).success ? [{ name, createdAt: LastModified }] : [];
    });
    const names = await untracked(db, old.map(({ name }) => name));
    const last = objects[objects.length - 1]?.Key;
    return { data: old.filter(({ name }) => names.has(name)), after: page.IsTruncated && last ? `storage:${last.slice("media/".length)}` : null };
  }
  const rows = await candidates(db, null, after);
  return { data: rows.slice(0, 50), after: rows.length > 50 ? rows[49].name : "storage" };
}

export async function oldObject(name: string) {
  const head = await s3Client.send(new HeadObjectCommand({ Bucket, Key: `media/${name}` }), storageOptions()).catch((error: unknown) => {
    if (typeof error === "object" && error && "$metadata" in error
      && (error.$metadata as { httpStatusCode?: number }).httpStatusCode === 404) return null;
    throw error;
  });
  if (!head) return null;
  if (!head.LastModified || !head.ETag || head.LastModified >= cutoff()) {
    throw new ApiError("BLOCKED", undefined, "फ़ाइल सात दिन से पुरानी नहीं है या उसकी तारीख नहीं मिली");
  }
  return head.ETag;
}

export const removeObject = (name: string, etag: string | null) => etag
  ? s3Client.send(new DeleteObjectCommand({ Bucket, Key: `media/${name}`, IfMatch: etag }), storageOptions()) : Promise.resolve();

export async function lockOrphan(db: Tx, name: string) {
  // References can live in HTML and JSON. Serialize their writers with the final check and deletion.
  await db.$executeRaw`LOCK TABLE "Article", "ArticleRevision", "DirectoryRelease", "Edition", "Event", "Gallery", "GalleryItem",
    "MediaAsset", "MediaVersion", "SiteRevision", "TeamMember", "TimelineEntry", "VideoItem" IN SHARE ROW EXCLUSIVE MODE`;
  const asset = await db.mediaAsset.findUnique({ where: { name }, include: { versions: { select: { objectName: true } } } });
  if (asset ? !(await candidates(db, name, null)).length : !(await untracked(db, [name])).has(name)) {
    throw new ApiError("BLOCKED", undefined, "यह फ़ाइल इस्तेमाल में है, नई है या हट चुकी है");
  }
  return asset;
}
