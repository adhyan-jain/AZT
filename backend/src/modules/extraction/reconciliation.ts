import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { storyAccessWhere } from "@/modules/stories/access";
import type { UserActor } from "@/policy";
import { withBlocks, type FullCandidate } from "./model";
import { currentItem } from "./proof";

type Db = Tx | PrismaClient;
type Scope = { id: number; editionFileId: number; editionId: number };
const normalized = (value: string) => value.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
const body = (item: FullCandidate) => item.blocks.filter((b) => b.role === "BODY" && !b.detached);
export const extractedText = (item: FullCandidate) => ({
  title: item.title, text: body(item).map((b) => b.text).join("\n\n"),
});
export const originalText = (item: FullCandidate) => ({
  title: item.blocks.filter((b) => b.role === "HEADLINE").map((b) => b.transcript ?? (b.source === "MANUAL" ? "" : b.text)).join(" ") || item.title,
  text: body(item).map((b) => b.transcript ?? (b.source === "MANUAL" ? "" : b.text)).join("\n\n"),
});
const firstPage = (item: FullCandidate) => item.blocks.find((b) => b.role === "HEADLINE")?.pageNumber
  ?? Math.min(...item.blocks.map((b) => b.pageNumber), Infinity);
export function sourceKey(editionId: number, item: FullCandidate) {
  const page = firstPage(item);
  const { title, text } = originalText(item);
  return { editionId, pageNumber: Number.isFinite(page) ? page : 0,
    fingerprint: sha256(JSON.stringify([normalized(title ?? ""), normalized(text)])) };
}

const tokens = (text: string) => new Set(normalized(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
const overlap = (a: Set<string>, b: Set<string>) => {
  const common = [...a].filter((word) => b.has(word)).length;
  return common / (a.size + b.size - common || 1);
};
const terms = (data: { title: string | null; text: string | null }) => ({
  title: tokens(data.title ?? ""), text: tokens((data.text ?? "").slice(0, 4000)),
});
const pageKey = (file: number, n: number) => `${file}:${n}`;
const provenanceKey = (item: FullCandidate) => {
  const block = item.blocks.find((b) => b.role === "HEADLINE") ?? item.blocks[0];
  const data = block?.provenance as { sourceHash?: string; polygon?: unknown } | null;
  return data?.sourceHash ? JSON.stringify([data.sourceHash, block.pageNumber, data.polygon ?? block.bbox]) : null;
};

export async function comparisonPool(db: Db, run: Scope, items: FullCandidate[]) {
  if (!items.length) return (_item: FullCandidate): { candidate: FullCandidate | null; articleId: number | null; score: number }[] => [];
  const prior = await db.candidate.findMany({
    where: { runId: { not: run.id }, kind: "STORY", run: { state: { not: "CANCELLED" }, editionFile: { editionId: run.editionId } },
      OR: [{ articleId: { not: null } }, { touchedAt: { not: null } },
        { runId: { lt: run.id }, run: { editionFileId: { not: run.editionFileId } } }] },
    include: { ...withBlocks, run: { select: { editionFileId: true } } }, orderBy: { id: "desc" },
  });
  const refs = prior.length ? await db.editionPage.findMany({
    where: { file: { editionId: run.editionId }, printLabel: { not: null } },
    select: { fileId: true, pageNumber: true, printLabel: true },
  }) : [];
  const labels = new Map(refs.map((p) => [pageKey(p.fileId, p.pageNumber), p.printLabel]));
  const words = [...new Set(items.flatMap((item) => [...tokens(item.title ?? "")]
    .filter((word) => word.length >= 4).sort((a, b) => b.length - a.length).slice(0, 3)))];
  const web = words.length ? await db.article.findMany({
    where: { deletedAt: null, AND: [
      { OR: [{ standalone: true }, { editionId: { not: run.editionId } }] },
      { OR: words.map((word) => ({ title: { contains: word, mode: "insensitive" } })) },
    ] },
    select: { id: true, title: true, searchText: true },
  }) : [];
  const old = prior.filter(currentItem).map((item) => ({
    item, page: firstPage(item), source: provenanceKey(item),
    inputs: terms(originalText(item)),
  }));
  const online = web.map((a) => ({ id: a.id, inputs: terms({ title: a.title, text: a.searchText }) }));
  return (item: FullCandidate) => {
    const input = terms(originalText(item));
    const page = firstPage(item);
    const label = labels.get(pageKey(run.editionFileId, page));
    const source = provenanceKey(item);
    const scored = old.flatMap((other) => {
      if (run.editionFileId === other.item.run.editionFileId && page !== other.page) return [];
      const title = overlap(input.title, other.inputs.title);
      const text = overlap(input.text, other.inputs.text);
      const print = page === other.page || (label != null && label === labels.get(pageKey(other.item.run.editionFileId, other.page)));
      const sameSource = source !== null && source === other.source;
      const score = sameSource ? 2 : title * 0.58 + text * 0.42 + (print ? 0.12 : 0);
      return (sameSource || (score >= 0.72 && (print || text >= 0.65))) ? [{ candidate: other.item, articleId: other.item.articleId, score }] : [];
    });
    const fromWeb = online.flatMap(({ id, inputs }) => {
      const title = overlap(input.title, inputs.title);
      const text = overlap(input.text, inputs.text);
      return title >= 0.85 && (text >= 0.35 || input.title.size >= 4)
        ? [{ candidate: null, articleId: id, score: title * 0.58 + text * 0.42 }] : [];
    });
    return [...scored, ...fromWeb].sort((a, b) => b.score - a.score);
  };
}

export const visibleStory = (actor: UserActor, ids: number[]): Prisma.ArticleWhereInput =>
  ({ id: { in: ids }, deletedAt: null, AND: [storyAccessWhere(actor)] });
