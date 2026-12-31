import { authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { uniqueSlug } from "@/utils/slugify";
import { Taxonomy, taxonomyTable } from "./queries";
import { taxonomyInput } from "./schemas";

export function saveTaxonomy(session: SessionInfo, kind: Taxonomy, body: unknown, ctx: CommandContext, id?: number) {
  const input = taxonomyInput.parse(body);
  const action = `${kind}.${id === undefined ? "create" : "update"}`;
  return runCommand({
    name: action, actorId: session.user.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const table = taxonomyTable(tx, kind);
    const name = input.name;
    const slug = input.slug || undefined;
    const result = id === undefined
      ? await table.create({
          data: { name, slug: slug ?? await uniqueSlug(name, kind, async (candidate) => {
            const other = await table.findUnique({ where: { slug: candidate } });
            return !!other && other.name !== name;
          }) },
        })
      : await table.update({ where: { id }, data: { name, slug } });
    return { result, audit: { action, resourceType: kind, resourceId: result.id } };
  });
}

export function deleteTaxonomy(session: SessionInfo, kind: Taxonomy, id: number, ctx: CommandContext) {
  const action = `${kind}.delete`;
  return runCommand({
    name: action, actorId: session.user.id, input: { id }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await taxonomyTable(tx, kind).delete({ where: { id } });
    return { result: { ok: true }, audit: { action, resourceType: kind, resourceId: id } };
  });
}
