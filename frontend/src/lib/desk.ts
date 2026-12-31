import type { BlockRole, Box, Candidate, CandidateSummary, CandidateKind, CandidateState, PageState, RunState } from "@/types/api";
import type { Status } from "@/components/ui/chip";

export const runStates: Record<RunState, [Status, string]> = {
  QUEUED: ["processing", "कतार में"],
  RUNNING: ["processing", "पेज पढ़े जा रहे हैं"],
  REVIEW_READY: ["check", "जाँच के लिए तैयार"],
  PARTIAL: ["importFailed", "अधूरा"],
  COMPLETED: ["published", "जाँच पूरी"],
  FAILED: ["importFailed", "विफल"],
  CANCELLED: ["withdrawn", "रद्द"],
  NEEDS_EXPORT: ["check", "PDF की प्रतीक्षा"],
  PREFLIGHT: ["processing", "PDF की जाँच जारी"],
  PAUSED: ["check", "रुका हुआ"],
  BLOCKED: ["importFailed", "अटका हुआ"],
};
export const pageStates: Record<PageState, string> = { PENDING: "कतार में", RUNNING: "चल रहा है", DONE: "पढ़ा गया", FAILED: "विफल" };
export const itemStates: Record<CandidateState, [Status, string]> = {
  NEEDS_REVIEW: ["check", "जाँच बाकी"],
  VERIFIED: ["approved", "सत्यापित"],
  EXCLUDED: ["withdrawn", "हटाया गया"],
  DRAFT_CREATED: ["draft", "ड्राफ़्ट बना"],
  LINKED: ["draft", "खबर से जुड़ा"],
  SPLIT: ["draft", "बाँटा गया"],
  MERGED: ["draft", "जोड़ा गया"],
  SUPERSEDED: ["draft", "पुराना हिस्सा"],
};
export const kinds: Record<CandidateKind, string> = { STORY: "खबर", AD: "विज्ञापन", NOTICE: "सूचना", UNCERTAIN: "तय नहीं" };
export const roles: Record<BlockRole, string> = { HEADLINE: "शीर्षक", DECK: "उपशीर्षक", BYLINE: "लेखक", BODY: "मुख्य पाठ", CAPTION: "तस्वीर का विवरण", IMAGE: "तस्वीर" };

export const isActive = (state: RunState) => state === "QUEUED" || state === "RUNNING";

export const itemName = (c: { title: string | null; firstLine?: string; blocks?: Candidate["blocks"] }) =>
  c.title || c.firstLine?.slice(0, 70) || c.blocks?.find((b) => b.text.trim())?.text.trim().slice(0, 70) || "पाठ नहीं मिला";

export const missingPhotos = (drafts: { missingImages: number }[]) =>
  `${drafts.reduce((sum, d) => sum + d.missingImages, 0)} तस्वीरें लाई नहीं जा सकीं। उन्हें हाथ से जोड़ना होगा।`;

/** Below this the editor is asked to compare with the image. */
export const unsure = (confidence: number | null) => confidence != null && confidence < 0.8;

export type ItemDraft = {
  title: string;
  byline: string;
  kind: CandidateKind;
  blocks: { id: number; role: BlockRole; text: string }[];
};

export const toDraft = (c: Candidate): ItemDraft => ({
  title: c.title ?? "",
  byline: c.byline ?? "",
  kind: c.kind,
  blocks: c.blocks.map(({ id, role, text }) => ({ id, role, text })),
});

/**
 * Only what the editor changed against the version they started from, so saving over a
 * newer version keeps the other person's changes to everything else. Null when nothing changed.
 */
export function changes(base: ItemDraft, draft: ItemDraft) {
  const out: Partial<Pick<ItemDraft, "title" | "byline" | "kind">> & { blocks?: { id: number; role?: BlockRole; text?: string; order?: number }[] } = {};
  if (draft.title !== base.title) out.title = draft.title;
  if (draft.byline !== base.byline) out.byline = draft.byline;
  if (draft.kind !== base.kind) out.kind = draft.kind;
  const moved = draft.blocks.some((b, i) => b.id !== base.blocks[i]?.id);
  const blocks = draft.blocks.flatMap((b, order) => {
    const old = base.blocks.find((o) => o.id === b.id);
    const change = {
      ...(b.role !== old?.role && { role: b.role }),
      ...(b.text !== old?.text && { text: b.text }),
      ...(moved && { order }),
    };
    return Object.keys(change).length ? [{ id: b.id, ...change }] : [];
  });
  if (blocks.length) out.blocks = blocks;
  return Object.keys(out).length ? out : null;
}

export function move<T>(list: T[], from: number, by: -1 | 1) {
  const next = [...list];
  [next[from], next[from + by]] = [next[from + by], next[from]];
  return next;
}

export const boxArea = ([x0, y0, x1, y1]: Box) => (x1 - x0) * (y1 - y0);
export function validBox(box: unknown, minSide = 0.001): box is Box {
  return Array.isArray(box) && box.length === 4 && box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    && box[2] > box[0] && box[3] > box[1] && box[2] - box[0] >= minSide && box[3] - box[1] >= minSide;
}

export function overlayOrder<T extends { id: number; bbox: Box }>(regions: T[]) {
  return [...regions].sort((a, b) => boxArea(b.bbox) - boxArea(a.bbox) || a.id - b.id);
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const roundCoord = (n: number) => Math.round(n * 10000) / 10000;

export function adjustBox([x0, y0, x1, y1]: Box, dx: number, dy: number, resize: boolean): Box {
  if (resize) return [x0, y0, roundCoord(clamp(x1 + dx, x0 + 0.001)), roundCoord(clamp(y1 + dy, y0 + 0.001))];
  const x = clamp(dx, -x0, 1 - x1);
  const y = clamp(dy, -y0, 1 - y1);
  return [x0 + x, y0 + y, x1 + x, y1 + y].map(roundCoord) as Box;
}

export function enclosingBox([x0, y0]: number[], [x1, y1]: number[]): Box {
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)].map((n) => roundCoord(clamp(n))) as Box;
}

export function queueItems<T extends CandidateSummary>(items: T[]) {
  const current = items.filter((c) => !["SPLIT", "MERGED", "SUPERSEDED"].includes(c.state));
  const removed = (c: T) => c.state === "EXCLUDED" || c.kind === "AD";
  const stories = current.filter((c) => !removed(c) && c.kind === "STORY");
  const exceptions = current.filter((c) => c.flags?.some((f) => f.critical && !f.resolution)
    || (!removed(c) && ((c.state === "NEEDS_REVIEW" && c.kind === "UNCERTAIN") || !!c.reasons?.length)));
  return { stories, exceptions, removed: current.filter(removed) };
}

export const openStory = (c: CandidateSummary) => c.state === "NEEDS_REVIEW" || c.state === "VERIFIED";
export const canBatch = (c: CandidateSummary) => openStory(c) && c.kind === "STORY" && !c.reasons?.length;
export const boundStories = (stories: CandidateSummary[], skipped: number[]) =>
  stories.filter((c) => canBatch(c) && !skipped.includes(c.id)).map(({ id, version }) => ({ id, expectedVersion: version }));
