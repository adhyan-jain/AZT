import { timingSafeEqual } from "node:crypto";
import type { Prisma, Submission, SubmissionKind, SubmissionState } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { assertTransition } from "@/lib/machines/transition";
import { CLOSED_SUBMISSIONS, SUBMISSION_LABELS, SUBMISSION_TRANSITIONS } from "@/lib/machines/submission";
import { can, type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { listInput, receiptInput, type StaffAction } from "./schemas";

export const missing = () => new ApiError("NOT_FOUND", "Submission not found", "संदेश नहीं मिला।");
export const submissionPermission = (kind: SubmissionKind) => kind === "ADVERTISING" ? "lead.manage" : "submission.manage";

export function mayView(actor: UserActor, item: Pick<Submission, "kind" | "assignedToId" | "state">) {
  return can(actor, submissionPermission(item.kind), {
    assigneeIds: item.assignedToId === null ? [] : [item.assignedToId],
    state: item.state,
  }).allowed;
}

export function requireVisible<T extends Pick<Submission, "kind" | "assignedToId" | "state">>(actor: UserActor, item: T | null): T {
  if (!item || !mayView(actor, item)) throw missing();
  return item;
}

const staffSummary = {
  id: true, reference: true, kind: true, state: true, title: true, assignedToId: true, createdAt: true, updatedAt: true,
  assignedTo: { select: { name: true } },
} satisfies Prisma.SubmissionSelect;

export function submissionKindScope(actor: UserActor, kind: SubmissionKind): Prisma.SubmissionWhereInput | undefined {
  const item = { kind, state: "RECEIVED" as const };
  if (mayView(actor, { ...item, assignedToId: null })) return { kind };
  if (mayView(actor, { ...item, assignedToId: actor.id })) return { kind, assignedToId: actor.id };
}

export async function list(actor: UserActor, raw: unknown) {
  const { q, kind, state, assignee, page, limit } = listInput.parse(raw);
  const scope: Prisma.SubmissionWhereInput[] = [];
  for (const kind of ["NEWS", "ADVERTISING"] as const) {
    const filter = kind === "NEWS" ? { not: "ADVERTISING" as const } : kind;
    const access = submissionKindScope(actor, kind);
    if (access) scope.push({ ...access, kind: filter });
  }
  if (!scope.length) throw new ApiError("FORBIDDEN");
  const where: Prisma.SubmissionWhereInput = {
    kind, state,
    assignedToId: assignee === "mine" ? actor.id : assignee === "unassigned" ? null : assignee,
    AND: [{ OR: scope }, ...(q ? [{
      OR: ["reference", "title", "body", "locality"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } })),
    }] : [])],
  };
  const [data, total, assignees] = await Promise.all([
    prisma.submission.findMany({ where, select: staffSummary, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
    prisma.submission.count({ where }),
    prisma.user.findMany({
      where: { assignedSubmissions: { some: { OR: scope } } },
      select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);
  return { data, total, page, limit, assignees };
}

export const assigneeSelect = { id: true, name: true, role: true, status: true, grants: true } satisfies Prisma.UserSelect;

export function mayAssign(user: Omit<UserActor, "type" | "mfaPending">, item: Pick<Submission, "kind" | "state">) {
  return user.status === "ACTIVE" && mayView({ ...user, type: "user", mfaPending: false }, { ...item, assignedToId: user.id });
}

export function conversionBlock(actor: UserActor, item: Pick<Submission, "kind" | "convertedAt" | "redactedAt">, withPhotos: boolean) {
  if (item.convertedAt) return "इस संदेश से मसौदा पहले ही बन चुका है।";
  if (item.redactedAt) return "इस संदेश की निजी जानकारी हटा दी गई है।";
  if (item.kind === "ADVERTISING") return "विज्ञापन से खबर का मसौदा नहीं बन सकता।";
  const resource = { ownerId: actor.id, assigneeIds: [actor.id] };
  const creation = can(actor, "draft.create", resource);
  if (!creation.allowed) return creation.reasonHi;
  if (withPhotos && !can(actor, "media.upload", resource).allowed) return "मसौदे में तस्वीर जोड़ने की अनुमति चाहिए।";
  return null;
}

function staffActions(actor: UserActor, item: Pick<Submission, "kind" | "state" | "redactedAt" | "convertedAt" | "assignedToId"> & {
  attachments: { contentType: string }[];
}) {
  const steps = SUBMISSION_TRANSITIONS[item.state];
  const closed = CLOSED_SUBMISSIONS.includes(item.state);
  const actions: StaffAction[] = ["note"];
  if (!closed && item.state !== "RECEIVED") actions.unshift("assign");
  if (steps.includes("NEEDS_DETAILS") && !item.redactedAt) actions.push("request-details");
  if (steps.includes("DUPLICATE")) actions.push("duplicate");
  if (closed) actions.push("reopen");
  if (!item.redactedAt && can(actor, "submission.manage", { assigneeIds: item.assignedToId ? [item.assignedToId] : [] }).allowed) actions.push("redact");

  const conversionWhy = conversionBlock(actor, item, item.attachments.some(({ contentType }) => contentType === "image/webp"));
  if (steps.includes("CONVERTED") && !conversionWhy) actions.push("convert");
  const transitions = steps.filter((state) => ["SCREENING", "VERIFYING", "RESOLVED", "SPAM", "REJECTED"].includes(state) && !closed);
  if (transitions.length) actions.push("transition");
  return {
    actions, transitions,
    conversionWhy: conversionWhy ?? (steps.includes("CONVERTED") ? null : "मसौदा बनाने से पहले पुष्टि की जाँच शुरू करें।"),
  };
}

const messages = { id: true, direction: true, text: true, createdAt: true } satisfies Prisma.SubmissionMessageSelect;

export async function detail(actor: UserActor, id: number) {
  const item = requireVisible(actor, await prisma.submission.findUnique({
    where: { id },
    select: {
      ...staffSummary,
      name: true, phone: true, email: true, body: true, locality: true, eventDate: true, page: true,
      listingReference: true, whatsappOk: true, contactPermission: true, consentAt: true, consentText: true,
      convertedAt: true, redactedAt: true, version: true,
      duplicateOf: { select: { id: true, kind: true, state: true, assignedToId: true } },
      article: { select: { id: true, slug: true } },
      convertedArticle: { select: { id: true } },
      attachments: { orderBy: { id: "asc" }, select: { id: true, contentType: true, size: true } },
      messages: { orderBy: { id: "asc" }, select: messages },
    },
  }));
  const allowed = staffActions(actor, item);
  const users = allowed.actions.includes("assign")
    ? await prisma.user.findMany({ where: { status: "ACTIVE" }, select: assigneeSelect, orderBy: [{ name: "asc" }, { id: "asc" }] })
    : [];
  const { duplicateOf, ...submission } = item;
  return {
    ...submission,
    duplicateOfId: duplicateOf && mayView(actor, duplicateOf) ? duplicateOf.id : null,
    ...allowed,
    assignees: users.filter((user) => mayAssign(user, item)).map(({ id, name }) => ({ id, name })),
  };
}

export async function attachment(actor: UserActor, id: number, attachmentId: number) {
  const row = await prisma.submissionAttachment.findFirst({
    where: { id: attachmentId, submissionId: id },
    select: { storageKey: true, contentType: true, size: true, submission: { select: { kind: true, state: true, assignedToId: true } } },
  });
  if (!row || !mayView(actor, row.submission)) throw missing();
  return row;
}

type Contact = Pick<Submission, "name" | "phone" | "email">;

export function withoutContact(text: string, item: Contact) {
  for (const value of [item.name, item.phone, item.email]) {
    if (value) text = text.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), "[निजी जानकारी]");
  }
  return text.replace(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi, "[ईमेल]")
    .replace(/(?<!\d)(?:\+91[ .-]?)?\d(?:[ .()-]?\d){9}(?!\d)/g, "[मोबाइल नंबर]");
}

export async function receiptItem(db: Tx, raw: unknown, lock = false) {
  const input = receiptInput.safeParse(raw);
  const reference = input.success ? input.data.reference : "";
  const code = input.success ? input.data.code : "";
  const where = { reference: /^AZT-[A-HJ-NP-Z2-9]{8}$/.test(reference) ? reference : "" };
  if (lock) await db.$queryRaw`SELECT id FROM "Submission" WHERE reference = ${where.reference} FOR UPDATE`;
  const item = await db.submission.findUnique({ where });
  const equal = timingSafeEqual(Buffer.from(item?.followUpHash ?? "0".repeat(64)), Buffer.from(sha256(code)));
  if (!item || !equal) throw missing();
  return item;
}

export async function receipt(db: Tx, item: Submission) {
  const thread = await db.submissionMessage.findMany({
    where: { submissionId: item.id, direction: { in: ["FROM_SENDER", "TO_SENDER"] } },
    select: { direction: true, text: true, createdAt: true }, orderBy: { id: "asc" },
  });
  return { state: SUBMISSION_LABELS[item.state], messages: thread.map((message) => ({ ...message, text: withoutContact(message.text, item) })) };
}

export function assertMove(from: SubmissionState, to: SubmissionState) {
  assertTransition(SUBMISSION_TRANSITIONS, from, to);
}
