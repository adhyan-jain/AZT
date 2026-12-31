import { GetObjectCommand } from "@aws-sdk/client-s3";
import type { CandidateBlock } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { s3Bucket as Bucket, s3Client } from "@/lib/s3";
import { issueAssignments, issueResource } from "@/modules/issues/model";
import { deleteImage, MAX_IMAGE_BYTES, newImageName, putImage, toWebp } from "@/modules/media/store";
import { can, UserActor } from "@/policy";

/** Where the worker puts its crop of an IMAGE block (docs/jobs.md). */
function cropKey(runId: number, { pageNumber, bbox }: Pick<CandidateBlock, "pageNumber" | "bbox">) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const box = bbox.map((v) => Math.round(Number(v) * 100_000)).join("-");
  return `derived/imports/${runId}/images/${pageNumber}/${box}.jpg`;
}

/** A crop as a clean picture, or null if there is none or it is no good. */
async function readCrop(key: string) {
  const object = await s3Client.send(new GetObjectCommand({ Bucket, Key: key })).catch((error: Error) => {
    // AWS says AccessDenied for a missing key when the login may not list the bucket.
    if (error.name === "NoSuchKey" || error.name === "AccessDenied") return null;
    throw error;
  });
  if (!object?.Body) return null;
  // Read even when too big, so the connection is released.
  const bytes = await object.Body.transformToByteArray();
  if (bytes.length > MAX_IMAGE_BYTES) return null;
  return toWebp(Buffer.from(bytes)).catch(() => null);
}

export async function discardPhotos(names: string[]) {
  for (const name of names) {
    // The reason drafting failed matters more than a leftover private file.
    await deleteImage(name).catch((error) => console.error(`[drafts] could not delete media/${name}:`, error));
  }
}

/**
 * Copies the printed photos of the stories about to be drafted into media,
 * before the transaction. Returns block id to media name; the caller discards
 * what it does not attach. Refusals are left to the command to report.
 */
export async function copyPhotos(actor: UserActor, runId: number, candidateIds: number[]) {
  const copies = new Map<number, string>();
  const run = await prisma.importRun.findUnique({
    where: { id: runId },
    select: { editionFile: { select: { edition: { include: { assignments: issueAssignments } } } } },
  });
  if (!run || !can(actor, "draft.prepare", issueResource(run.editionFile.edition)).allowed) return copies;

  const candidates = await prisma.candidate.findMany({
    where: { runId, id: { in: candidateIds }, kind: "STORY", state: { in: ["VERIFIED", "DRAFT_CREATED", "LINKED"] } },
    select: { articleId: true, blocks: { where: { role: "IMAGE" }, orderBy: [{ order: "asc" }, { id: "asc" }] } },
  });
  const drafted = await prisma.article.findMany({
    where: { id: { in: candidates.flatMap((c) => c.articleId ?? []) } },
    select: { id: true },
  });
  const blocks = candidates.filter((c) => !drafted.some((a) => a.id === c.articleId)).flatMap((c) => c.blocks);

  try {
    for (const block of blocks) {
      const key = cropKey(runId, block);
      const webp = key && (await readCrop(key));
      if (!webp) continue;
      const name = newImageName();
      // Recorded first: a write that fails may still have stored the object.
      copies.set(block.id, name);
      await putImage(name, webp);
    }
  } catch (error) {
    await discardPhotos([...copies.values()]);
    throw error;
  }
  return copies;
}
