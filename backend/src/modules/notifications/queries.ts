import type { CmsNotification, Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { editionAccessWhere, storyAccessWhere } from "@/modules/stories/access";
import { mayView } from "@/modules/submissions/queries";
import { settings } from "@/modules/operations/settings";
import { can, type UserActor } from "@/policy";

export const kinds = ["ASSIGNED", "RETURNED", "APPROVED", "JOB_FAILED", "SCHEDULE_FAILED"] as const;

export async function visibleNotifications(db: Tx, actor: UserActor, notes: CmsNotification[]) {
  const ids = (type: string) => [...new Set(notes.filter((note) => note.resourceType === type).map((note) => note.resourceId))];
  const articles = ids("Article");
  const editions = ids("Edition");
  const submissions = ids("Submission");
  const [stories, inbox, issues] = await Promise.all([
    articles.length ? db.article.findMany({ where: { id: { in: articles }, deletedAt: null, AND: [storyAccessWhere(actor)] }, select: { id: true } }) : [],
    submissions.length ? db.submission.findMany({ where: { id: { in: submissions } }, select: { id: true, kind: true, assignedToId: true, state: true } }) : [],
    editions.length ? db.edition.findMany({ where: { id: { in: editions }, AND: [editionAccessWhere(actor)] }, select: { id: true } }) : [],
  ]);
  const storyIds = new Set(stories.map(({ id }) => id));
  const issueIds = new Set(issues.map(({ id }) => id));
  const submissionIds = new Set(inbox.filter((item) => mayView(actor, item)).map(({ id }) => id));
  return notes.filter(({ resourceType, resourceId }) => {
    if (resourceType === "Article") return storyIds.has(resourceId);
    if (resourceType === "Submission") return submissionIds.has(resourceId);
    if (resourceType === "Edition") return issueIds.has(resourceId);
    if (resourceType === "Job") return can(actor, "ops.manage").allowed;
    if (resourceType === "SiteRevision") return can(actor, "site.manage").allowed;
    return false;
  });
}

export async function notifications(db: Tx, actor: UserActor) {
  const [prefs, config] = await Promise.all([db.cmsNotificationPreference.findMany({ where: { userId: actor.id } }), settings(db)]);
  const preferences = kinds.map((kind) => ({ kind, enabled: prefs.find((pref) => pref.kind === kind)?.enabled ?? true }));
  const notes = config.cmsNotifications ? await db.cmsNotification.findMany({
    where: { userId: actor.id }, orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { id: "desc" }], take: 500,
  }) : [];
  const visible = await visibleNotifications(db, actor, notes);
  return {
    enabled: config.cmsNotifications, unread: visible.filter(({ readAt }) => !readAt).length, preferences,
    data: visible.slice(0, 50).map(({ id, kind, resourceType, resourceId, createdAt, readAt }) => ({ id, kind, resourceType, resourceId, createdAt, readAt })),
  };
}

export const noteOwner = (userId: number, id: number): Prisma.CmsNotificationWhereInput => ({ id, userId });
