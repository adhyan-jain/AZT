import { authorizeStaff } from "@/lib/authorise";
import { runCommand, type CommandContext } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import type { SessionInfo } from "@/modules/auth/session";
import { sessionAccess, type UserActor } from "@/policy";
import prisma from "@/utils/prisma";
import { assignStory } from "./assignments";
import { addTags, submit } from "./commands";
import { bulkInput, filterInput } from "./schemas";

function allowFilters(actor: UserActor) {
  if (!sessionAccess(actor).permissions.includes("revision.view")) throw new ApiError("FORBIDDEN");
}

export function savedFilters(actor: UserActor) {
  allowFilters(actor);
  return prisma.storyFilter.findMany({
    where: { userId: actor.id }, select: { id: true, name: true, query: true }, orderBy: { name: "asc" },
  });
}

export function saveFilter(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { name, query } = filterInput.parse(body);
  return runCommand({
    name: "article.filter.save", actorId: session.actor.id, input: { name, query }, ctx,
    authorize: async (tx) => allowFilters(await authorizeStaff(tx, session)),
  }, async (tx) => {
    const data = { userId: session.actor.id, name, query };
    const result = await tx.storyFilter.upsert({ where: { userId_name: { userId: data.userId, name } },
      create: data, update: { query }, select: { id: true, name: true, query: true } });
    return { result, audit: { action: "article.filter.save", resourceType: "StoryFilter", resourceId: result.id } };
  });
}

export function removeFilter(session: SessionInfo, id: number, ctx: CommandContext) {
  return runCommand({
    name: "article.filter.delete", actorId: session.actor.id, input: { id }, ctx,
    authorize: async (tx) => allowFilters(await authorizeStaff(tx, session)),
  }, async (tx) => {
    const { count } = await tx.storyFilter.deleteMany({ where: { id, userId: session.actor.id } });
    if (!count) throw new ApiError("NOT_FOUND", "Saved filter not found", "सहेजी हुई छँटाई नहीं मिली");
    return { result: { ok: true }, audit: { action: "article.filter.delete", resourceType: "StoryFilter", resourceId: id } };
  });
}

export async function bulkStories(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { items, action } = bulkInput.parse(body);
  const { kind, ...fields } = action;
  const results = [];
  for (const { id, expectedVersion } of items) {
    const itemCtx = { ...ctx, idempotencyKey: ctx.idempotencyKey ? sha256(`${ctx.idempotencyKey}:${id}`) : undefined };
    try {
      const result = kind === "assign" ? await assignStory(session, id, { ...fields, expectedVersion }, itemCtx)
        : kind === "tag" ? await addTags(session, id, { ...fields, expectedVersion }, itemCtx)
        : await submit(session, id, { expectedVersion }, itemCtx);
      results.push({ id, ok: true, version: result.version });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      results.push({ id, ok: false, error: err.toBody().error });
    }
  }
  return results;
}
