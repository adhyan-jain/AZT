import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { managedEvents, hasResult, photoConsent, resultConsent } from "@/modules/events/model";
import { approvalIsValid, issueAssignments, issueResource } from "@/modules/issues/model";
import { editionAccessWhere, editionViewPermissions, storyAccessWhere } from "@/modules/stories/access";
import { missingAlt, publicStoryWhere, removalReferences } from "@/modules/stories/model";
import { can, sessionAccess, type UserActor } from "@/policy";
import { dayAfter } from "./settings";

export const restorePermissions = ["draft.edit", "article.purge", "publication.publish", "publication.correct", "event.manage", "site.manage"] as const;
const articleFields = { id: true, title: true, version: true, deletedAt: true, withdrawnAt: true } as const;
const check = (id: string, label: string, href: string, detail: string) => ({ id, label, href, detail });

export async function checks(db: Tx, actor: UserActor, page: number, kind: "alt" | "rights" | "consent" | "links") {
  const rights = sessionAccess(actor).permissions;
  const allowed = { alt: rights.includes("revision.view"), rights: can(actor, "site.manage").allowed,
    consent: rights.includes("event.manage"), links: can(actor, "site.manage").allowed };
  if (!allowed[kind]) throw new ApiError("FORBIDDEN");
  const skip = (page - 1) * 50;
  switch (kind) {
    case "alt": {
      const entries = await db.article.findMany({
        where: { deletedAt: null, AND: [storyAccessWhere(actor)], workingRevision: { OR: [
          { featuredImage: { not: null } }, { content: { contains: "<img", mode: "insensitive" } },
        ] } },
        select: { id: true, title: true, workingRevision: { select: { featuredImage: true, imageAlt: true, content: true } } },
        orderBy: { id: "desc" },
      });
      const rows = entries.filter(({ workingRevision }) => workingRevision && missingAlt(workingRevision));
      return { data: rows.slice(skip, skip + 50).map((row) => check(String(row.id), row.title, `/admin/articles/${row.id}`, "तस्वीर का विवरण लिखें")), next: rows.length > skip + 50 };
    }
    case "rights": {
      const now = clock.now();
      const rows = await db.mediaAsset.findMany({
        where: { purgedAt: null, archivedAt: null, kind: { not: "EVIDENCE" }, OR: [
          { rights: "" }, { rightsExpiresAt: { lte: dayAfter(now, 30) } }, { revokedAt: { not: null } },
        ] },
        select: { name: true, caption: true, rightsExpiresAt: true, revokedAt: true }, orderBy: { name: "asc" }, skip, take: 51,
      });
      return { data: rows.slice(0, 50).map((row) => check(row.name, row.caption || row.name, `/admin/media?q=${row.name}`,
        row.revokedAt ? "इस्तेमाल की अनुमति वापस ली गई" : !row.rightsExpiresAt ? "इस्तेमाल की अनुमति दर्ज करें"
          : row.rightsExpiresAt <= now ? "इस्तेमाल की अनुमति खत्म हो गई" : "इस्तेमाल की अनुमति जल्द खत्म होगी")), next: rows.length > 50 };
    }
    case "consent": {
      const guardian: Prisma.EventEntryWhereInput = { isMinor: true, OR: [{ guardianConsentAt: null }, { guardianConsentVersion: null }] };
      const rows = await db.event.findMany({
        where: { deletedAt: null, AND: [managedEvents(actor)], OR: [
          { entries: { some: { redactedAt: null, OR: [guardian, { AND: [hasResult, { NOT: resultConsent() }] }] } } },
          { photos: { some: { entries: { some: { NOT: photoConsent() } } } } },
        ] },
        select: { id: true, title: true }, skip, take: 51, orderBy: { id: "desc" },
      });
      return { data: rows.slice(0, 50).map((row) => check(String(row.id), row.title, `/admin/events/${row.id}`, "नाम या तस्वीर छापने की सहमति देखें")), next: rows.length > 50 };
    }
    case "links": {
      const last = await db.siteLinkCheck.findFirst({ orderBy: { id: "desc" }, select: { broken: true, createdAt: true } });
      const broken = (last?.broken ?? []) as { source: string; href: string }[];
      const articles = await db.article.findMany({ where: { ...publicStoryWhere, slug: { in: broken.filter(({ source }) => source.startsWith("/articles/"))
        .map(({ source }) => source.slice(10)) } }, select: { id: true, slug: true } });
      const sources = new Map(articles.map(({ id, slug }) => [`/articles/${slug}`, id]));
      const editable = await db.article.findMany({ where: { id: { in: [...sources.values()] }, AND: [storyAccessWhere(actor)] }, select: { id: true } });
      const own = new Set(editable.map(({ id }) => id));
      const rows = broken.flatMap(({ source, href }, index) => {
        const article = sources.get(source);
        if (source.startsWith("/articles/") && !article) return [];
        const fix = article ? own.has(article) ? `/admin/articles/${article}` : source : source.startsWith("/pages/") ? "/admin/pages" : "/admin/site";
        return [check(String(index), source, fix, href)];
      });
      return { data: rows.slice(skip, skip + 50), next: rows.length > skip + 50, checkedAt: last?.createdAt ?? null };
    }
  }
}

export async function restoreRows(db: Tx, actor: UserActor, page: number, kind: "story" | "issue" | "event" | "media") {
  const rights = sessionAccess(actor).permissions;
  const signed = (key: (typeof restorePermissions)[number]) => rights.includes(key);
  const skip = (page - 1) * 50;
  if (kind === "story") {
    if (!rights.includes("revision.view") || !restorePermissions.slice(0, 4).some(signed)) throw new ApiError("FORBIDDEN");
    const rows = await db.article.findMany({
      where: { AND: [storyAccessWhere(actor)], OR: [
        { deletedAt: { not: null }, AND: [storyAccessWhere(actor, ["draft.edit", "article.purge"])] },
        { publication: "WITHDRAWN", deletedAt: null, AND: [storyAccessWhere(actor, ["publication.publish", "publication.correct"])] },
      ] },
      select: { ...articleFields, liveRevisionId: true }, skip, take: 51, orderBy: { id: "desc" },
    });
    const editable = await db.article.findMany({ where: { id: { in: rows.map(({ id }) => id) }, AND: [storyAccessWhere(actor, ["draft.edit"])] }, select: { id: true } });
    const canEdit = new Set(editable.map(({ id }) => id));
    const releasable = await db.article.findMany({ where: { id: { in: rows.filter((row) => row.liveRevisionId).map(({ id }) => id) },
      AND: [storyAccessWhere(actor, ["publication.publish"])] }, select: { id: true } });
    const canPublish = new Set(releasable.map(({ id }) => id));
    return { data: await Promise.all(rows.slice(0, 50).map(async (row) => ({
      id: row.id, title: row.title, at: row.deletedAt ?? row.withdrawnAt, version: row.version,
      impact: row.deletedAt ? "खबर फिर ड्राफ़्ट में दिखेगी" : "खबर फिर वेबसाइट पर दिखेगी",
      references: await removalReferences(db, row.id),
      href: row.deletedAt ? "/admin/articles/bin" : `/admin/articles/${row.id}`,
      endpoint: row.deletedAt ? canEdit.has(row.id) ? `/api/articles/${row.id}/restore` : null
        : canPublish.has(row.id) ? `/api/articles/${row.id}/release` : null,
      republish: !row.deletedAt,
    }))), next: rows.length > 50 };
  }
  if (kind === "issue") {
    if (!editionViewPermissions.some((right) => rights.includes(right)) || !signed("publication.publish") && !signed("publication.correct")) throw new ApiError("FORBIDDEN");
    const rows = await db.edition.findMany({ where: { publication: "WITHDRAWN", AND: [editionAccessWhere(actor)] },
      include: { assignments: issueAssignments, files: true, _count: { select: { articles: { where: storyAccessWhere(actor) } } } },
      orderBy: { id: "desc" } });
    const visible = rows.filter((row) => ["publication.publish", "publication.correct"].some((permission) =>
      can(actor, permission as "publication.publish" | "publication.correct", issueResource(row)).allowed));
    return { data: visible.slice(skip, skip + 50).map((row) => ({
      id: row.id, title: row.title, at: row.withdrawnAt, version: row.version, references: { stories: row._count.articles },
      href: `/admin/editions/${row.id}`, impact: "अंक, PDF और पन्ने फिर वेबसाइट पर दिखेंगे",
      endpoint: approvalIsValid(row, row.files) && can(actor, "publication.publish", issueResource(row)).allowed ? `/api/editions/${row.id}/release` : null,
    })), next: visible.length > skip + 50 };
  }
  if (kind === "event") {
    if (!signed("event.manage")) throw new ApiError("FORBIDDEN");
    const rows = await db.event.findMany({ where: { deletedAt: { not: null }, AND: [managedEvents(actor)] },
      select: { id: true, title: true, deletedAt: true, version: true, _count: { select: { entries: true } } },
      orderBy: { id: "desc" }, skip, take: 51 });
    return { data: rows.slice(0, 50).map((row) => ({ id: row.id, title: row.title, version: row.version, at: row.deletedAt,
      references: { entries: row._count.entries }, impact: "कार्यक्रम फिर सूची में दिखेगा",
      href: `/admin/events/${row.id}`, endpoint: `/api/admin/events/${row.id}/actions/restore` })), next: rows.length > 50 };
  }
  if (!can(actor, "site.manage").allowed) throw new ApiError("FORBIDDEN");
  const rows = await db.mediaAsset.findMany({ where: { archivedAt: { not: null }, revokedAt: null, purgedAt: null },
    select: { name: true, caption: true, archivedAt: true, version: true }, skip, take: 51, orderBy: { name: "asc" } });
  return { data: rows.slice(0, 50).map((row) => ({ id: row.name, title: row.caption || row.name, at: row.archivedAt, version: row.version,
    href: `/admin/media?q=${row.name}`, impact: "फ़ाइल फिर मीडिया सूची में दिखेगी। अनुमति है तो जुड़े पन्नों पर भी दिखेगी।",
    endpoint: `/api/admin/media/${row.name}/restore` })), next: rows.length > 50 };
}
