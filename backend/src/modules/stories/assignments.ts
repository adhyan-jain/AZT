import type { StoryAssignmentRole } from "@/generated/prisma/client";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, writeAudit, type CommandContext, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { lockUser, type SessionInfo } from "@/modules/auth/session";
import { assertVersion, issueAssignments, issueResource, lockIssue, needIssue } from "@/modules/issues/model";
import { can, isStaff, type Resource, type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { need, storyCommand } from "./commands";
import { lockArticle, storyNotFound, storyResource, storyScopeInclude, storyViewDecision } from "./model";
import { editionAssignment, storyAssignment, transferInput, versionRequired } from "./schemas";

const roles = ["AUTHOR", "EDITOR", "REVIEWER"] as const;
const unavailable = () => new ApiError("BLOCKED", "Staff member does not have the required rights here", "इस काम के लिए उस कर्मचारी के पास अनुमति नहीं है");
const userSelect = { id: true, name: true, role: true, status: true, grants: true } as const;
const asActor = (user: Omit<UserActor, "type" | "mfaPending">): UserActor => ({ ...user, type: "user", mfaPending: false });

function eligible(actor: UserActor, resource: Resource, role?: StoryAssignmentRole) {
  if (!isStaff(actor)) return false;
  const assigned = { ...resource, assigneeIds: [...(resource.assigneeIds ?? []), actor.id] };
  if (role === "AUTHOR") {
    const asAuthor = { ...assigned, authorIds: [actor.id], state: "DRAFT" };
    return can(actor, "revision.view", asAuthor).allowed && can(actor, "draft.edit", asAuthor).allowed
      && (can(actor, "draft.submit", asAuthor).allowed || can(actor, "approval.request", asAuthor).allowed);
  }
  if (role === "EDITOR") return can(actor, "revision.view", assigned).allowed &&
    can(actor, "draft.edit", assigned).allowed && can(actor, "article.assign", assigned).allowed;
  if (role === "REVIEWER") return can(actor, "revision.annotate", assigned).allowed && can(actor, "revision.view", assigned).allowed;
  return (["edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare"] as const)
    .every((permission) => can(actor, permission, assigned).allowed);
}

const staffCandidates = () => prisma.user.findMany({ where: { status: "ACTIVE" }, select: userSelect, orderBy: { id: "asc" } });
const option = (a: { id: number; name: string | null }) => ({ id: a.id, name: a.name });
const date = (dueAt?: string) => dueAt ? new Date(dueAt) : undefined;

async function target(tx: Tx, userId: number) {
  await lockUser(tx, userId);
  const user = await tx.user.findUnique({ where: { id: userId }, select: userSelect });
  if (!user) throw unavailable();
  return asActor(user);
}

export async function storyAssignmentOptions(actor: UserActor, ids: number[]) {
  const stories = await prisma.article.findMany({ where: { id: { in: ids }, deletedAt: null }, include: storyScopeInclude });
  if (stories.length !== ids.length || stories.some((story) => !storyViewDecision(actor, story).allowed)) throw storyNotFound();
  const resources = stories.map(storyResource);
  for (const resource of resources) assertCan(actor, "article.assign", resource);
  const users = await staffCandidates();
  return Object.fromEntries(roles.map((role) => [role, users.filter((u) => resources.every((r) => eligible(asActor(u), r, role))).map(option)]));
}

export async function editionAssignmentOptions(actor: UserActor, id: number) {
  const edition = await prisma.edition.findUnique({ where: { id }, include: { assignments: issueAssignments } });
  if (!edition) throw new ApiError("NOT_FOUND", "Issue not found", "अंक नहीं मिला");
  needIssue(actor, edition, "edition.assign");
  const resource = issueResource(edition);
  return (await staffCandidates()).filter((u) => eligible(asActor(u), resource)).map(option);
}

export function assignStory(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = storyAssignment.parse(body);
  const { userId, role, dueAt, note } = input;
  return storyCommand("article.assign", session, id, input, ctx, "article.assign", async (tx, article, actor) => {
    if (!eligible(await target(tx, userId), storyResource(article), role)) throw unavailable();
    const open = article.assignments.find((a) => a.userId === userId && a.role === role);
    if (open) throw new ApiError("CONFLICT", "This assignment is already open", "यह काम पहले से सौंपा गया है");
    const { id: assignmentId } = await tx.storyAssignment.create({
      data: { articleId: id, userId, role, dueAt: date(dueAt), note, assignedById: actor.id },
    });
    return { diff: { assignmentId, userId, role } };
  });
}

export function endStoryAssignment(session: SessionInfo, id: number, assignmentId: number, body: unknown, ctx: CommandContext) {
  const input = versionRequired.parse(body);
  return storyCommand("article.unassign", session, id, { assignmentId, ...input }, ctx, "article.assign", async (tx, article) => {
    if (!article.assignments.some((a) => a.id === assignmentId)) throw new ApiError("NOT_FOUND", "Open assignment not found", "सौंपा हुआ काम नहीं मिला");
    await tx.storyAssignment.update({ where: { id: assignmentId }, data: { endedAt: clock.now() } });
    return { diff: { assignmentId } };
  });
}

export function changeEditionAssignment(session: SessionInfo, id: number, assignmentId: number | null, body: unknown, ctx: CommandContext) {
  const add = assignmentId === null ? editionAssignment.parse(body) : null;
  const input = add ?? versionRequired.parse(body);
  const action = assignmentId === null ? "edition.assign" : "edition.unassign";
  return runCommand({
    name: action, actorId: session.actor.id, input: { id, assignmentId, ...input }, ctx,
    authorize: async (tx) => {
      const actor = await authorizeStaff(tx, session);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('assignment.work'))`;
      const edition = await lockIssue(tx, id);
      needIssue(actor, edition, "edition.assign");
      return { actor, edition };
    },
  }, async (tx, { actor, edition }) => {
    assertVersion(edition.version, input.expectedVersion);
    let changedId = assignmentId;
    if (add) {
      if (!eligible(await target(tx, add.userId), issueResource(edition))) throw unavailable();
      if (edition.assignments.some((a) => a.userId === add.userId && !a.endedAt)) {
        throw new ApiError("CONFLICT", "This assignment is already open", "यह काम पहले से सौंपा गया है");
      }
      // Older fixtures and installations can still have owner-only issues.
      if (!edition.assignments.length && edition.createdById && edition.createdById !== add.userId &&
        await tx.user.count({ where: { id: edition.createdById } })) {
        await tx.editionAssignment.create({ data: { editionId: id, userId: edition.createdById, assignedById: actor.id } });
      }
      const row = await tx.editionAssignment.create({
        data: { editionId: id, userId: add.userId, assignedById: actor.id, dueAt: date(add.dueAt), note: add.note },
      });
      changedId = row.id;
    } else {
      const open = edition.assignments.find((a) => a.id === assignmentId && !a.endedAt);
      if (!open) throw new ApiError("NOT_FOUND", "Open assignment not found", "सौंपा हुआ काम नहीं मिला");
      await tx.editionAssignment.update({ where: { id: open.id }, data: { endedAt: clock.now() } });
    }
    const { version } = await tx.edition.update({ where: { id }, data: { version: { increment: 1 } }, select: { version: true } });
    return { result: { id, version }, audit: { action, resourceType: "Edition", resourceId: id, diff: { assignmentId: changedId } } };
  });
}

async function openWork(db: Tx, userId: number) {
  const [stories, editions] = await Promise.all([
    db.article.findMany({ where: { assignments: { some: { userId, endedAt: null } } },
      include: storyScopeInclude, orderBy: { id: "asc" } }),
    db.edition.findMany({ where: { assignments: { some: { userId, endedAt: null } } },
      include: { assignments: issueAssignments }, orderBy: { id: "asc" } }),
  ]);
  return { stories, editions };
}

export async function transferOptions(actor: UserActor, userId: number) {
  assertCan(actor, "user.manage");
  if (!(await prisma.user.count({ where: { id: userId } }))) throw new ApiError("NOT_FOUND");
  const { stories, editions } = await openWork(prisma, userId);
  for (const story of stories) {
    if (!storyViewDecision(actor, story).allowed) throw storyNotFound();
    need(actor, story, "article.assign");
  }
  for (const edition of editions) needIssue(actor, edition, "edition.assign");
  return {
    stories: stories.length, editions: editions.length,
    people: !stories.length && !editions.length ? [] : (await staffCandidates()).filter((u) => {
      if (u.id === userId) return false;
      const candidate = asActor(u);
      return stories.every((story) => story.assignments.filter((a) => a.userId === userId)
        .every((a) => eligible(candidate, storyResource(story), a.role)))
        && editions.every((edition) => eligible(candidate, issueResource(edition)));
    }).map(option),
  };
}

export function transferWork(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext) {
  const input = transferInput.parse(body);
  if (userId === input.toUserId) throw new ApiError("VALIDATION", "Choose another staff member", "दूसरा कर्मचारी चुनें");
  return runCommand({
    name: "work.transfer", actorId: session.actor.id, input: { userId, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "user.manage"),
  }, async (tx, actor) => {
    // All assignment changes share this lock with transfer's work snapshot.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('assignment.work'))`;
    if (!await tx.user.count({ where: { id: userId } })) throw new ApiError("NOT_FOUND", "Staff member not found", "कर्मचारी नहीं मिला");
    const work = await openWork(tx, userId);
    let stories = 0;
    let editions = 0;
    const now = clock.now();
    const replacement = await target(tx, input.toUserId);

    for (const found of work.editions) {
      const edition = await lockIssue(tx, found.id);
      needIssue(actor, edition, "edition.assign");
      if (!eligible(replacement, issueResource(edition))) throw unavailable();
      const from = edition.assignments.find((a) => a.userId === userId && !a.endedAt);
      if (!from) continue;
      if (!edition.assignments.some((a) => a.userId === replacement.id && !a.endedAt)) {
        await tx.editionAssignment.create({ data: { editionId: edition.id, userId: replacement.id, assignedById: actor.id, dueAt: from.dueAt, note: from.note } });
      }
      await tx.editionAssignment.update({ where: { id: from.id }, data: { endedAt: now } });
      await tx.edition.update({ where: { id: edition.id }, data: { version: { increment: 1 } } });
      await writeAudit(tx, actor.id, ctx.correlationId, { action: "edition.assignment.transfer", resourceType: "Edition", resourceId: edition.id,
        diff: { fromUserId: userId, toUserId: replacement.id } });
      editions++;
    }
    for (const found of work.stories) {
      const story = await lockArticle(tx, found.id);
      if (!storyViewDecision(actor, story).allowed) throw storyNotFound();
      need(actor, story, "article.assign");
      for (const from of story.assignments.filter((a) => a.userId === userId)) {
        if (!eligible(replacement, storyResource(story), from.role)) throw unavailable();
        if (!story.assignments.some((a) => a.role === from.role && a.userId === replacement.id)) {
          await tx.storyAssignment.create({ data: { articleId: story.id, userId: replacement.id, assignedById: actor.id, role: from.role, dueAt: from.dueAt, note: from.note } });
        }
        await tx.storyAssignment.update({ where: { id: from.id }, data: { endedAt: now } });
      }
      await tx.article.update({ where: { id: story.id }, data: { version: { increment: 1 } } });
      await writeAudit(tx, actor.id, ctx.correlationId, { action: "article.assignment.transfer", resourceType: "Article", resourceId: story.id,
        diff: { fromUserId: userId, toUserId: replacement.id } });
      stories++;
    }
    const result = { stories, editions };
    return { result, audit: { action: "work.transfer", resourceType: "User", resourceId: userId, diff: { ...result, toUserId: replacement.id } } };
  });
}
