import { isDeepStrictEqual } from "node:util";
import { Prisma, type CandidateBlock } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { assertTransition } from "@/lib/machines/transition";
import { CANDIDATE_TRANSITIONS } from "@/lib/machines/import";
import type { Content } from "@/modules/stories/model";
import { withBlocks, type FullCandidate } from "./model";
import { json } from "./proof";

export const touch = () => ({ touchedAt: clock.now(), version: { increment: 1 } });
export const snapshot = ({
  id, state, kind, title, byline, manualTitle, manualByline, flags, flagResolutions, order, articleId, reconciliation, blocks,
}: FullCandidate) => ({
  id, state, kind, title, byline, manualTitle, manualByline, flags, flagResolutions, order, articleId, reconciliation,
  blocks: blocks.map(({ createdAt, updatedAt, candidateId, ...block }) => block),
});

type Snapshot = ReturnType<typeof snapshot>;
export type ProofEffect = { jobId?: number; article?: { id: number; version: number; addedLinks: number[]; previousContent?: Content } };

export async function recordChange(tx: Tx, runId: number, action: string, before: FullCandidate[], ids: number[], effect?: ProofEffect) {
  const rows = await tx.candidate.findMany({ where: { id: { in: ids } }, include: withBlocks, orderBy: { id: "asc" } });
  return tx.proofChange.create({ data: {
    runId, action, candidateIds: ids, before: json(before.map(snapshot)), after: json(rows.map(snapshot)), createdAt: clock.now(),
    effect: effect ? json(effect) : undefined,
  } });
}

const conflict = () => new ApiError("CONFLICT", "This change can no longer be undone", "इस बीच हिस्सा बदल गया। यह बदलाव वापस नहीं हो सकता।");

export async function latestChange(tx: Tx, candidate: FullCandidate) {
  const change = await tx.proofChange.findFirst({
    where: { runId: candidate.runId, candidateIds: { has: candidate.id }, undoneAt: null }, orderBy: { id: "desc" },
  });
  if (!change) throw new ApiError("BLOCKED", "No proof changes to undo", "वापस लेने के लिए कोई बदलाव नहीं है।");
  const current = await tx.candidate.findMany({ where: { id: { in: change.candidateIds } }, include: withBlocks, orderBy: { id: "asc" } });
  const later = await tx.proofChange.count({
    where: { runId: candidate.runId, candidateIds: { hasSome: change.candidateIds }, undoneAt: null, id: { gt: change.id } },
  });
  if (later || !isDeepStrictEqual(current.map(snapshot), change.after)) throw conflict();
  return change;
}

function blockFields({ id, bbox, provenance, ...block }: Omit<CandidateBlock, "createdAt" | "updatedAt" | "candidateId">) {
  return { ...block, bbox: json(bbox), provenance: provenance == null ? Prisma.DbNull : json(provenance) };
}

export async function restoreChange(tx: Tx, change: Awaited<ReturnType<typeof latestChange>>) {
  const before = change.before as unknown as Snapshot[];
  const made = (change.after as unknown as Snapshot[]).filter((item) => !before.some((c) => c.id === item.id));
  for (const { id, state } of made) {
    assertTransition(CANDIDATE_TRANSITIONS, state, "SUPERSEDED");
    await tx.candidate.update({ where: { id }, data: { state: "SUPERSEDED", ...touch() } });
  }
  const blockIds = before.flatMap((c) => c.blocks.map((b) => b.id));
  // Move relinked blocks back before removing boxes that the command created.
  for (const { id, blocks } of before) {
    for (const block of blocks) {
      const fields = { ...blockFields(block), candidateId: id };
      await tx.candidateBlock.upsert({ where: { id: block.id }, create: { id: block.id, ...fields }, update: fields });
    }
  }
  await tx.candidateBlock.deleteMany({ where: { candidateId: { in: before.map((c) => c.id) }, id: { notIn: blockIds } } });
  for (const { id, blocks, flags, flagResolutions, ...fields } of before) {
    await tx.candidate.update({ where: { id }, data: { ...fields, flags: json(flags), flagResolutions: json(flagResolutions), ...touch() } });
  }
  await tx.proofChange.update({ where: { id: change.id }, data: { undoneAt: clock.now() } });
  return before.map((c) => c.id);
}
