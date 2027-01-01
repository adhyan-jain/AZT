import type { Candidate, CandidateBlock, Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";

type Block = Pick<CandidateBlock, "text" | "transcript" | "detached">;
type Item = Pick<Candidate, "title" | "byline" | "flags" | "flagResolutions"> & { blocks: Block[] };

const sensitive = [
  ["CHECK_PHONE", /(?:^|[^\p{Nd}])(?:\+?(?:91|९१)[ .-]?)?(?:[6-9६-९][\p{Nd}]{4}[ .-]?[\p{Nd}]{5})(?!\p{Nd})/u, "जाँचें कि इसमें निजी फ़ोन नंबर तो नहीं है।"],
  ["CHECK_ADDRESS", /(?:मकान|घर|फ्लैट)\s*(?:नंबर|नं\.?|संख्या)|(?:house|flat)\s*(?:no\.?|#)\s*\p{Nd}/iu, "जाँचें कि इसमें किसी का निजी पता तो नहीं है।"],
  ["CHECK_MINOR", /(?:^|[^\p{L}])(?:नाबालिग|बालक|बालिका|minor)(?!\p{L})|(?:[1१][0-7०-७]|[1-9१-९])\s*[-–]?\s*(?:वर्षीय|साल का|साल की|years? old)/iu, "जाँचें कि इसमें किसी बच्चे की पहचान तो नहीं खुल रही है।"],
] as const;

export type ProofFlag = { code: string; message?: string; messageHi?: string; page?: number; bbox?: number[] };
export const flagsOf = ({ flags }: Pick<Candidate, "flags">) => Array.isArray(flags) ? flags as ProofFlag[] : [];
export const resolutionsOf = ({ flagResolutions }: Pick<Candidate, "flagResolutions">) =>
  flagResolutions && typeof flagResolutions === "object" && !Array.isArray(flagResolutions)
    ? flagResolutions as Record<string, string> : {};

const missing = new Set(["NOTHING_READ", "UNREAD_AREA", "UNRESOLVED_REGION", "CONTINUATION_UNMATCHED", "BODY_INCOMPLETE"]);
const critical = new Set([
  "NOTHING_READ", "UNREAD_AREA", "CONTINUATION_UNMATCHED", "CONTINUATION_DOUBTFUL",
  "CONTINUATION_BYLINE_DIFFERS", "CONTINUATION_DATE_DIFFERS", "CONTINUATION_NUMBER_DIFFERS",
  "DOUBTFUL_HEADLINE", "BODY_INCOMPLETE",
  "PAID_CONTENT", ...sensitive.map(([code]) => code),
]);

export function proofFlags(item: Item) {
  const text = [item.title, item.byline, ...item.blocks.flatMap((b) => [b.text, b.transcript])].join("\n");
  const checks = sensitive.filter(([, rule]) => rule.test(text)).map(([code, , messageHi]) => ({ code, messageHi }));
  const resolutions = resolutionsOf(item);
  return [...flagsOf(item), ...checks].map((flag) => ({
    ...flag, critical: critical.has(flag.code), resolution: resolutions[flag.code] ?? null,
  }));
}

export const hasMissing = (item: Pick<Candidate, "flags" | "flagResolutions">) =>
  flagsOf(item).some(({ code }) => missing.has(code) && !resolutionsOf(item)[code]);
export const hasCritical = (item: Item) => proofFlags(item).some((f) => f.critical && !f.resolution);
export const needsReprintDecision = (item: Pick<Candidate, "flags" | "reconciliation">) =>
  !item.reconciliation && flagsOf(item).some((flag) => flag.code === "POSSIBLE_REPRINT");
export const isSensitive = (flag: { code: string }) => sensitive.some(([code]) => code === flag.code);
export const historyStates = ["SPLIT", "MERGED", "SUPERSEDED"] as const;
export const currentItem = (item: Pick<Candidate, "state">) => !historyStates.some((state) => item.state === state);
export const proofBlocker = { code: "PROOF_CHECK", message: "Resolve the critical print checks", messageHi: "छपी खबरों की ज़रूरी जाँच वजह लिखकर पूरी करें।" };
export function assertCriticalCleared(item: Item) {
  if (hasCritical(item)) throw new ApiError("BLOCKED", proofBlocker.message, proofBlocker.messageHi);
}

const proofFields = { title: true, byline: true, flags: true, flagResolutions: true,
  blocks: { select: { text: true, transcript: true, detached: true } },
} as const;

export async function storyProofBlockers(db: Tx, articleId: number) {
  const candidates = await db.candidate.findMany({ where: { articleId, state: { in: ["LINKED", "DRAFT_CREATED"] } }, select: proofFields });
  return candidates.some(hasCritical) ? [proofBlocker] : [];
}

export function cleanReasons(item: Omit<Item, "blocks"> & Pick<Candidate, "confidence" | "state" | "reconciliation"> & { blocks: CandidateBlock[] }) {
  const reasons: string[] = [];
  if (!item.title?.trim()) reasons.push("शीर्षक लिखें।");
  if (!item.blocks.some((b) => !b.detached && b.role === "BODY" && b.text.trim())) reasons.push("खबर का पाठ जोड़ें।");
  if (item.state === "NEEDS_REVIEW") {
    if (item.confidence != null && item.confidence < 0.8) reasons.push("पाठ को पेज से मिलाएँ।");
    reasons.push(...proofFlags(item).filter((f) => !f.resolution && f.code !== "POSSIBLE_REPRINT")
      .map((f) => f.messageHi || "इस हिस्से को छपे पेज से मिलाएँ।"));
  } else if (hasCritical(item)) reasons.push(proofBlocker.messageHi);
  if (needsReprintDecision(item)) reasons.push("मिलती खबर देखें।");
  return [...new Set(reasons)];
}

export async function issueProofBlockers(db: Tx, fileId: number) {
  const run = await db.importRun.findFirst({
    where: { editionFileId: fileId, state: { not: "CANCELLED" } },
    orderBy: { id: "desc" },
    select: { state: true, candidates: {
      where: { state: { notIn: [...historyStates] } },
      select: proofFields,
    } },
  });
  if (run && !["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(run.state)) {
    return [{ code: "PROOF_PENDING", message: "Finish reading the issue first", messageHi: "पहले अंक के पेज पढ़ने का काम पूरा करें।" }];
  }
  return run?.candidates.some(hasCritical) ? [proofBlocker] : [];
}

export const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
