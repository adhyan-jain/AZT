import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { CLOSED_SUBMISSIONS } from "@/lib/machines/submission";
import { managedEvents } from "@/modules/events/model";
import { approvalBlockers, approvalIsValid, candidateFile, issueAssignments, issueResource } from "@/modules/issues/model";
import { editionAccessWhere, editionViewPermissions, storyAccessWhere, storyAssignmentWhere } from "@/modules/stories/access";
import { mayView } from "@/modules/submissions/queries";
import { can, sessionAccess, type UserActor } from "@/policy";
import { auditNames, auditRows } from "./audit";
import { dayAfter, editorialDate, editorialMidnight, settings } from "./settings";

const articleSelect = { id: true, title: true } as const;
const editionSelect = { id: true, title: true, startDate: true } as const;
const open = { in: ["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "SCHEDULED"] } satisfies Prisma.EnumRevisionStateFilter;
const story = (row: { id: number; title: string }) => ({ ...row, href: `/admin/articles/${row.id}` });
const issue = (row: { id: number; title: string; startDate?: Date | null }) => ({ ...row, href: `/admin/editions/${row.id}` });

export async function dashboard(db: Tx, actor: UserActor) {
  const { permissions } = sessionAccess(actor);
  const stories = storyAccessWhere(actor);
  const editions = editionAccessWhere(actor);
  const storyRights = permissions.includes("revision.view");
  const issueRights = editionViewPermissions.some((key) => permissions.includes(key));
  const now = clock.now();
  const today = editorialMidnight(editorialDate(now));
  const week = dayAfter(today, -((new Date(editorialDate(now)).getUTCDay() + 6) % 7));
  const until = dayAfter(week, 7);
  const inWeek = { gte: week, lt: until };
  const branches: Record<string, () => Promise<unknown>> = {};
  const inboxRights = permissions.includes("submission.manage");
  if (storyRights || issueRights || inboxRights) branches.tasks = async () => {
    const sw = { deletedAt: null, workingRevision: { state: open }, AND: [stories, storyAssignmentWhere(actor.id)] };
    const ew = { publication: "UNRELEASED" as const, AND: [editions, { OR: [
      { assignments: { some: { userId: actor.id, endedAt: null } } },
      { assignments: { none: {} }, createdById: actor.id },
    ] }] };
    const [s, e, sc, ec, inbox] = await Promise.all([
      storyRights ? db.article.findMany({ where: sw, select: articleSelect, orderBy: { updatedAt: "desc" }, take: 8 }) : [],
      issueRights ? db.edition.findMany({ where: ew, select: editionSelect, orderBy: { startDate: "asc" }, take: 8 }) : [],
      storyRights ? db.article.count({ where: sw }) : 0,
      issueRights ? db.edition.count({ where: ew }) : 0,
      inboxRights ? db.submission.findMany({ where: { assignedToId: actor.id, state: { notIn: [...CLOSED_SUBMISSIONS] },
        kind: { not: "ADVERTISING" } }, select: { id: true, title: true, kind: true, state: true, assignedToId: true },
        orderBy: { updatedAt: "desc" } }) : [],
    ]);
    const assigned = inbox.filter((item) => mayView(actor, item));
    return { count: sc + ec + assigned.length, rows: [...s.map(story), ...e.map(issue),
      ...assigned.slice(0, 8).map(({ id, title }) => ({ id, title, href: `/admin/inbox/${id}` }))] };
  };
  if (permissions.includes("approval.grant") && (storyRights || issueRights)) branches.approvals = async () => {
    const sw = { deletedAt: null, workingRevision: { state: "IN_REVIEW" as const },
      AND: [stories, storyAccessWhere(actor, ["approval.grant"])] };
    const [s, sc, candidates] = await Promise.all([
      storyRights ? db.article.findMany({ where: sw, select: articleSelect, take: 8, orderBy: { id: "asc" } }) : [],
      storyRights ? db.article.count({ where: sw }) : 0,
      issueRights ? db.edition.findMany({ where: editions, include: { assignments: issueAssignments,
        files: { include: { pages: { select: { pageNumber: true, state: true } } } } }, orderBy: { startDate: "asc" } }) : [],
    ]);
    const pending = candidates.filter((edition) => {
      if (!can(actor, "approval.grant", issueResource(edition)).allowed) return false;
      const file = candidateFile(edition, edition.files);
      return file && !approvalBlockers(edition, file).length && (edition.approvedFileId !== file.id || !approvalIsValid(edition, edition.files));
    });
    return { count: sc + pending.length, rows: [...s.map(story), ...pending.slice(0, 8).map(issue)] };
  };
  if (issueRights) branches.due = async () => {
    const { issueDay } = await settings(db);
    const month = new Date(editorialDate(now));
    const cycle = (offset: number) => editorialMidnight(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, issueDay)).toISOString().slice(0, 10));
    const offset = cycle(0) > now ? -1 : 0;
    const start = cycle(offset);
    const end = cycle(offset + 1);
    const where = { publication: "UNRELEASED" as const, startDate: { lt: end }, endDate: { gt: start }, AND: [editions] };
    const [rows, count] = await Promise.all([
      db.edition.findMany({ where, select: editionSelect, orderBy: { startDate: "asc" }, take: 12 }),
      db.edition.count({ where }),
    ]);
    const global = can(actor, "edition.manage").allowed || can(actor, "publication.publish").allowed;
    const missing = global && !(await db.edition.count({ where: {
      startDate: { lte: start }, endDate: { gt: start }, special: false, publication: { not: "WITHDRAWN" }, AND: [editions],
    } }));
    return { count, rows: rows.map(issue), start, end, missing };
  };
  if (permissions.includes("proof.work")) branches.names = async () => {
    const runs = await db.importRun.findMany({ where: {
      state: { in: ["REVIEW_READY", "PARTIAL", "RUNNING"] }, editionFile: { edition: editions },
    }, select: { id: true, editionFile: { select: { edition: { include: { assignments: issueAssignments } } } } } });
    const where: Prisma.CandidateWhereInput = { state: "NEEDS_REVIEW", kind: { in: ["STORY", "UNCERTAIN"] }, manualByline: false, blocks: { some: { role: "BYLINE" as const, source: "OCR" as const } },
      runId: { in: runs.filter(({ editionFile }) => can(actor, "proof.work", issueResource(editionFile.edition)).allowed).map(({ id }) => id) } };
    const [count, rows] = await Promise.all([db.candidate.count({ where }),
      db.candidate.findMany({ where, select: { id: true, runId: true, title: true }, take: 8, orderBy: { id: "asc" } })]);
    return { count, rows: rows.map((row) => ({ ...row, title: row.title || "छपा हुआ नाम", href: `/admin/imports/${row.runId}` })) };
  };
  if (can(actor, "ops.manage").allowed) branches.jobs = async () => ({
    count: await db.job.count({ where: { status: "DEAD" } }),
    rows: [{ id: 1, title: "रुके काम देखें", href: "/admin/operations?state=DEAD" }],
  });
  if (can(actor, "site.manage").allowed) branches.rights = async () => {
    const where = { revokedAt: null, archivedAt: null, rightsExpiresAt: { gte: now, lt: dayAfter(now, 30) } };
    const [count, rows] = await Promise.all([db.mediaAsset.count({ where }), db.mediaAsset.findMany({
      where, select: { name: true, caption: true, rightsExpiresAt: true }, take: 8, orderBy: { rightsExpiresAt: "asc" },
    })]);
    return { count, rows: rows.map(({ name, caption, rightsExpiresAt }) => ({ id: name, title: caption || name, date: rightsExpiresAt, href: `/admin/media?q=${name}` })) };
  };
  if (storyRights || issueRights || permissions.includes("event.manage")) branches.calendar = async () => {
    const [ed, es, st, sa, ea] = await Promise.all([
      issueRights ? db.edition.findMany({ where: { AND: [editions], startDate: inWeek }, select: editionSelect }) : [],
      permissions.includes("event.manage") ? db.event.findMany({ where: { ...managedEvents(actor), deletedAt: null, startsAt: inWeek },
        select: { id: true, title: true, startsAt: true } }) : [],
      storyRights ? db.article.findMany({ where: { deletedAt: null, AND: [stories], workingRevision: { state: "SCHEDULED", scheduledFor: inWeek } },
        select: { ...articleSelect, workingRevision: { select: { scheduledFor: true } } } }) : [],
      storyRights ? db.storyAssignment.findMany({ where: { userId: actor.id, endedAt: null, dueAt: inWeek,
        article: { deletedAt: null, AND: [stories] } }, select: { dueAt: true, article: { select: articleSelect } } }) : [],
      issueRights ? db.editionAssignment.findMany({ where: { userId: actor.id, endedAt: null, dueAt: inWeek, edition: editions },
        select: { dueAt: true, edition: { select: editionSelect } } }) : [],
    ]);
    const rows = [...ed.map((row) => ({ ...issue(row), date: row.startDate! })),
      ...es.map((row) => ({ ...row, date: row.startsAt, href: `/admin/events/${row.id}` })),
      ...st.map((row) => ({ ...story(row), date: row.workingRevision!.scheduledFor! })),
      ...sa.map((row) => ({ ...story(row.article), date: row.dueAt! })),
      ...ea.map((row) => ({ ...issue(row.edition), date: row.dueAt! }))].sort((a, b) => +a.date - +b.date);
    return { count: rows.length, rows, start: week, end: until };
  };
  if (storyRights && permissions.includes("article.assign")) branches.workload = async () => {
    const rows = await db.storyAssignment.findMany({ distinct: ["userId", "articleId"], select: { userId: true, articleId: true,
      user: { select: { name: true } } }, where: { endedAt: null, user: { status: "ACTIVE" },
        article: { deletedAt: null, workingRevision: { state: open }, AND: [stories, storyAccessWhere(actor, ["article.assign"])] },
      } });
    const totals = new Map<number, { id: number; name: string | null; count: number }>();
    for (const { userId, user } of rows) {
      const total = totals.get(userId);
      if (total) total.count++;
      else totals.set(userId, { id: userId, name: user.name, count: 1 });
    }
    return [...totals.values()].sort((a, b) => b.count - a.count || a.id - b.id);
  };
  if (storyRights) branches.filters = () => db.storyFilter.findMany({ where: { userId: actor.id }, select: { id: true, name: true, query: true }, orderBy: { id: "asc" } });
  if (actor.role === "ADMIN") branches.activity = async () => auditNames(db, (await auditRows(db, {}, 8)).data, true);
  return Object.fromEntries(await Promise.all(Object.entries(branches).map(async ([key, load]) => {
    try { return [key, { data: await load() }]; }
    catch { return [key, { error: "यह हिस्सा नहीं खुला। फिर कोशिश करें।" }]; }
  })));
}
