import { Prisma, type SubjectKind } from "@/generated/prisma/client";
import { authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand, type Tx } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { appendChanges } from "@/modules/distribution/journal";
import { publicStoryWhere } from "@/modules/stories/model";
import { uniqueSlug } from "@/utils/slugify";
import { Taxonomy, taxonomyTable } from "./queries";
import { taxonomyInput } from "./schemas";

const subjectKind: Record<Taxonomy, SubjectKind> = { region: "PLACE", community: "COMMUNITY", category: "TOPIC" };
const tableName = { region: Prisma.sql`"Region"`, community: Prisma.sql`"Community"`, category: Prisma.sql`"Category"` };

async function syncSubject(tx: Tx, taxonomy: Taxonomy, legacy: { id: number; name: string; slug: string }) {
  const kind = subjectKind[taxonomy];
  const subject = await tx.subject.findUnique({ where: { kind_legacyId: { kind, legacyId: legacy.id } } });
  if (subject) {
    if (subject.name !== legacy.name) await tx.subject.update({ where: { id: subject.id }, data: {
      name: legacy.name, version: { increment: 1 },
    } });
    return;
  }
  const taken = async (slug: string) => {
    const key = { kind_slug: { kind, slug } };
    return !!(await tx.subject.findUnique({ where: key }) || await tx.subjectSlug.findUnique({ where: key }));
  };
  const slug = await taken(legacy.slug) ? await uniqueSlug(legacy.name, taxonomy, taken) : legacy.slug;
  await tx.subject.create({ data: { kind, legacyId: legacy.id, name: legacy.name, slug } });
}

export function saveTaxonomy(session: SessionInfo, kind: Taxonomy, body: unknown, ctx: CommandContext, id?: number) {
  const input = taxonomyInput.parse(body);
  const action = `${kind}.${id === undefined ? "create" : "update"}`;
  return runCommand({
    name: action, actorId: session.user.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('taxonomy.subjects'))`;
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
    await syncSubject(tx, kind, result);
    return { result, audit: { action, resourceType: kind, resourceId: result.id } };
  });
}

export function deleteTaxonomy(session: SessionInfo, kind: Taxonomy, id: number, ctx: CommandContext) {
  const action = `${kind}.delete`;
  return runCommand({
    name: action, actorId: session.user.id, input: { id }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    // The parent lock prevents new classifications between the lookup and the cascading delete.
    await tx.$queryRaw`SELECT id FROM ${tableName[kind]} WHERE id = ${id} FOR UPDATE`;
    const reference = { region: { regions: { some: { regionId: id } } }, community: { communities: { some: { communityId: id } } },
      category: { categories: { some: { categoryId: id } } } }[kind];
    const articles = await tx.article.findMany({ where: { ...publicStoryWhere, ...reference }, select: { id: true }, orderBy: { id: "asc" } });
    await taxonomyTable(tx, kind).delete({ where: { id } });
    await tx.subject.updateMany({ where: { kind: subjectKind[kind], legacyId: id }, data: { hidden: true, version: { increment: 1 } } });
    await appendChanges(tx, ...articles.map(({ id }) => ({ kind: "STORY", objectId: id, action: "UPDATE" } as const)));
    return { result: { ok: true }, audit: { action, resourceType: kind, resourceId: id } };
  });
}
