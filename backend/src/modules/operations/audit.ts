import type { AuditEvent, Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import type { z } from "zod";
import { csv } from "./csv";
import { auditFilter } from "./schemas";
import { dayAfter, editorialMidnight } from "./settings";

const select = { id: true, actorId: true, occurredAt: true, action: true, resourceType: true, resourceId: true, diff: true } as const;
const safeWords = new Set([
  "ACTIVE", "SUSPENDED", "DEACTIVATED", "ADMIN", "VIEWER", "ALLOW", "DENY", "GLOBAL", "EDITION", "REGION", "COMMUNITY", "CATEGORY", "CHANNEL",
  "AUTHOR", "EDITOR", "REVIEWER", "DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "SCHEDULED", "RELEASED",
  "UNRELEASED", "LIVE", "WITHDRAWN", "QUEUED", "RUNNING", "SUCCEEDED", "DEAD", "CANCELLED", "PUBLISHED", "POSTPONED", "COMPLETED",
  "RECEIVED", "SCREENING", "ASSIGNED", "VERIFYING", "CONVERTED", "RESOLVED", "NEEDS_DETAILS", "DUPLICATE", "SPAM", "PENDING",
  "ACCEPTED", "WAITLISTED", "DECLINED", "ATTENDED", "OPEN", "APPLIED", "DISMISSED",
  "title", "excerpt", "content", "author", "featuredImage", "imageAlt", "imageCredit", "imageCaption", "regionIds", "communityIds", "categoryIds",
  "tagIds", "isHighlighted", "editionId", "pdfPageNumber", "standalone", "publicAnalytics", "cmsNotifications",
]);
const fields = new Set([
  "from", "to", "role", "status", "state", "publication", "effect", "scopeType", "scopeId", "assignmentId", "userId", "fromUserId",
  "toUserId", "revisionId", "fromRevision", "sourceId", "fileId", "editionFileId", "annotationId", "grantId", "fields", "links", "pages",
  "publishAt", "expiresAt", "sessionsRevoked", "unverifiedEmailOverride", "publishNow", "read", "enabled", "count", "version", "limit",
]);

function safeDiff(value: Prisma.JsonValue): Prisma.JsonValue {
  if (typeof value === "boolean" || typeof value === "number" || value === null) return value;
  if (typeof value === "string") return safeWords.has(value) || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? value : null;
  if (Array.isArray(value)) return value.map(safeDiff).filter((item) => item !== null);
  return Object.fromEntries(Object.entries(value).filter(([name]) => fields.has(name))
    .map(([name, item]) => [name, safeDiff(item ?? null)]).filter(([, item]) => item !== null));
}

export function auditView(row: Pick<AuditEvent, keyof typeof select>) {
  const { diff, resourceId, ...event } = row;
  const id = resourceId && (/^[1-9]\d{0,9}$/.test(resourceId) || (row.resourceType === "Media" && /^[a-f0-9-]{36}\.(webp|mp4|vtt|pdf)$/.test(resourceId))) ? resourceId : null;
  return { ...event, resourceId: id, diff: diff && typeof diff === "object" && !Array.isArray(diff) ? safeDiff(diff) : null };
}

/** Upload parts and logins would bury everything else, so screens leave them out until someone searches. */
const routine = ["editionFile.part", "auth.login", "auth.reauth"];

/** Screens show who and what by name. Titles can be private, so callers ask for them only for admins. */
export async function auditNames(db: Tx, rows: ReturnType<typeof auditView>[], titles: boolean) {
  const ids = (type: string) => [...new Set(rows.filter((row) => titles && row.resourceType === type && row.resourceId).map((row) => Number(row.resourceId)))];
  const find = (type: string) => ({ where: { id: { in: ids(type) } }, select: { id: true, title: true } });
  const [users, Article, Edition, Event] = await Promise.all([
    db.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((row) => row.actorId ?? []))] } }, select: { id: true, name: true } }),
    db.article.findMany(find("Article")), db.edition.findMany(find("Edition")), db.event.findMany(find("Event")),
  ]);
  const found: Record<string, { id: number; title: string }[]> = { Article, Edition, Event };
  return rows.map((row) => ({ ...row, actorName: users.find(({ id }) => id === row.actorId)?.name ?? null,
    title: found[row.resourceType]?.find(({ id }) => String(id) === row.resourceId)?.title ?? null }));
}

export async function auditRows(db: Tx, filter: z.infer<typeof auditFilter>, limit = 50, all = false) {
  const match = (text: string) => ({ contains: text, mode: "insensitive" as const });
  const object: Prisma.AuditEventWhereInput | undefined = filter.object
    ? /^[1-9]\d{0,9}$/.test(filter.object) ? { resourceId: filter.object } : { resourceType: match(filter.object) } : undefined;
  const rows = await db.auditEvent.findMany({
    where: {
      id: filter.before ? { lt: filter.before } : undefined,
      actorId: filter.actor, action: filter.action ? match(filter.action) : all || Object.entries(filter).some(([key, value]) => key !== "before" && value) ? undefined : { notIn: routine },
      occurredAt: { gte: filter.from ? editorialMidnight(filter.from) : undefined,
        lt: filter.to ? dayAfter(editorialMidnight(filter.to)) : undefined },
      AND: [object ?? {}, filter.q ? { OR: [{ action: match(filter.q) }, { resourceType: match(filter.q) },
        ...(/^[1-9]\d{0,9}$/.test(filter.q) ? [{ resourceId: filter.q }] : [])] } : {}],
    },
    select, orderBy: { id: "desc" }, take: limit + 1,
  });
  const data = rows.slice(0, limit).map(auditView);
  return { data, before: rows.length > limit ? data[data.length - 1].id : null };
}

export async function auditDetail(db: Tx, id: number) {
  const row = await db.auditEvent.findUnique({ where: { id }, select });
  if (!row) throw new ApiError("NOT_FOUND");
  return auditView(row);
}

export async function auditCsv(db: Tx, filter: z.infer<typeof auditFilter>) {
  const { data, before } = await auditRows(db, filter, 10000, true);
  if (before) throw new ApiError("VALIDATION", undefined, "कृपया कम तारीखें चुनें। एक बार में १०,००० बदलाव डाउनलोड कर सकते हैं।");
  return csv([["क्रमांक", "समय", "किसने", "काम", "किस पर", "उसका क्रमांक", "बदलाव"],
    ...data.map((row) => [row.id, row.occurredAt.toISOString(), row.actorId, row.action, row.resourceType, row.resourceId,
      row.diff ? JSON.stringify(row.diff) : null])]);
}
