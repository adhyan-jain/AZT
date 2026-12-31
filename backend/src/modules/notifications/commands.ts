import { z } from "zod";
import type { AuditEvent, NotificationKind } from "@/generated/prisma/client";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import type { SessionInfo } from "@/modules/auth/session";
import { issueAssignments, canViewIssue } from "@/modules/issues/model";
import { settings } from "@/modules/operations/settings";
import { storyScopeInclude, storyViewDecision } from "@/modules/stories/model";
import { mayView } from "@/modules/submissions/queries";
import { can, isStaff } from "@/policy";
import { kinds, noteOwner, visibleNotifications } from "./queries";

const signals: Record<string, NotificationKind> = {
  "article.assign": "ASSIGNED", "edition.assign": "ASSIGNED", "submission.staff.assign": "ASSIGNED",
  "article.assignment.transfer": "ASSIGNED", "edition.assignment.transfer": "ASSIGNED",
  "article.requestChanges": "RETURNED", "article.approve": "APPROVED", "edition.approve": "APPROVED",
  "article.schedule.blocked": "SCHEDULE_FAILED", "site.schedule.blocked": "SCHEDULE_FAILED",
  "operations.job.dead": "JOB_FAILED",
};

export async function notifyAudit(tx: Tx, audit: AuditEvent) {
  const kind = Object.prototype.hasOwnProperty.call(signals, audit.action) ? signals[audit.action] : undefined;
  const resourceId = Number(audit.resourceId);
  if (!kind || !Number.isInteger(resourceId) || resourceId <= 0 || !(await settings(tx)).cmsNotifications) return;
  const { resourceType } = audit;
  const diff = audit.diff as { userId?: number; toUserId?: number; assignmentId?: number; scheduledById?: number } | null;
  const article = resourceType === "Article" ? await tx.article.findUnique({ where: { id: resourceId }, include: storyScopeInclude }) : null;
  const issue = resourceType === "Edition" ? await tx.edition.findUnique({ where: { id: resourceId }, include: { assignments: issueAssignments } }) : null;
  const site = resourceType === "SiteRevision" ? await tx.siteRevision.findUnique({ where: { id: resourceId }, select: { authorId: true } }) : null;
  const submission = resourceType === "Submission" ? await tx.submission.findUnique({
    where: { id: resourceId }, select: { kind: true, state: true, assignedToId: true },
  }) : null;
  let recipients: (number | null | undefined)[] = [];
  if (kind === "ASSIGNED") {
    recipients = [submission?.assignedToId ?? diff?.userId ?? diff?.toUserId ?? issue?.assignments.find(({ id }) => id === diff?.assignmentId)?.userId];
  } else if (kind === "SCHEDULE_FAILED") {
    recipients = [diff?.scheduledById ?? site?.authorId];
  } else if (article) {
    recipients = [article.createdById, ...article.assignments.map(({ userId }) => userId)];
  } else if (issue) {
    recipients = [issue.createdById, ...issue.assignments.filter(({ endedAt }) => !endedAt).map(({ userId }) => userId)];
  }
  const ids = [...new Set(recipients.filter((id): id is number => Number.isInteger(id)))];
  const users = await tx.user.findMany({
    where: { status: "ACTIVE", ...(kind === "JOB_FAILED" ? { role: "ADMIN" } : { id: { in: ids } }),
      cmsNotificationPreferences: { none: { kind, enabled: false } } },
    select: { id: true, role: true, status: true, grants: true },
  });
  const relevant = users.filter((user) => {
    const actor = { ...user, type: "user" as const, mfaPending: false };
    return isStaff(actor) && (article && !article.deletedAt ? storyViewDecision(actor, article).allowed
      : issue ? canViewIssue(actor, issue) : submission ? mayView(actor, submission) : site ? can(actor, "site.manage").allowed : kind === "JOB_FAILED" && can(actor, "ops.manage").allowed);
  });
  if (relevant.length) await tx.cmsNotification.createMany({
    data: relevant.map(({ id }) => ({ userId: id, kind, resourceId, resourceType, source: String(audit.id), createdAt: clock.now() })),
    skipDuplicates: true,
  });
}

export function markRead(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const { read } = z.strictObject({ read: z.boolean() }).parse(body);
  return runCommand({ name: "notifications.read", actorId: session.user.id, input: { id, read }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      const note = await tx.cmsNotification.findFirst({ where: noteOwner(actor.id, id) });
      if (!note || !(await visibleNotifications(tx, actor, [note])).length) throw new ApiError("NOT_FOUND");
    },
  }, async (tx) => {
    await tx.cmsNotification.update({ where: { id }, data: { readAt: read ? clock.now() : null } });
    return { result: { ok: true }, audit: { action: "notifications.read", resourceType: "CmsNotification", resourceId: id, diff: { read } } };
  });
}

export function setPreference(session: SessionInfo, kindRaw: unknown, body: unknown, ctx: CommandContext) {
  const kind = z.enum(kinds).parse(kindRaw);
  const { enabled } = z.strictObject({ enabled: z.boolean() }).parse(body);
  return runCommand({ name: "notifications.preference", actorId: session.user.id, input: { kind, enabled }, ctx,
    authorize: (tx) => authorizeStaff(tx, session),
  }, async (tx, actor) => {
    const userId = actor.id;
    await tx.cmsNotificationPreference.upsert({ where: { userId_kind: { userId, kind } }, create: { userId, kind, enabled }, update: { enabled } });
    return { result: { ok: true }, audit: { action: "notifications.preference", resourceType: "CmsNotificationPreference", diff: { kind, enabled } } };
  });
}
