import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import type { SessionInfo } from "@/modules/auth/session";
import { assertVersion } from "@/modules/issues/model";
import { mergeImpact } from "./subjects.queries";
import { subjectInput, subjectMove, subjectUndo } from "./subjects.schemas";

const lockSubjects = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('taxonomy.subjects'))`;

export function saveSubject(session: SessionInfo, body: unknown, ctx: CommandContext, id?: number) {
  const { expectedVersion, affiliations, ...input } = subjectInput.parse(body);
  const action = id ? "subject.update" : "subject.create";
  return runCommand({
    name: action, actorId: session.actor.id, input: { id, expectedVersion, ...input, affiliations }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await lockSubjects(tx);
    const row = id ? await tx.subject.findUnique({ where: { id } }) : null;
    if (id && !row) throw new ApiError("NOT_FOUND");
    assertVersion(row?.version ?? 0, expectedVersion);
    if (row?.mergedIntoId || (row && row.kind !== input.kind)) throw new ApiError("BLOCKED", undefined, "यह नाम अभी बदला नहीं जा सकता");
    const key = { kind_slug: { kind: input.kind, slug: input.slug } };
    const [current, alias] = await Promise.all([
      tx.subject.findUnique({ where: key }), tx.subjectSlug.findUnique({ where: key }),
    ]);
    if ((current && current.id !== id) || (alias && alias.subjectId !== id)) {
      throw new ApiError("CONFLICT", undefined, "यह लिंक पहले से इस्तेमाल हो रहा है");
    }
    for (let parentId = input.parentId; parentId !== null;) {
      const parent = await tx.subject.findUnique({ where: { id: parentId } });
      if (!parent || parent.kind !== input.kind || parent.mergedIntoId || parent.hidden || parent.id === id) {
        throw new ApiError("VALIDATION", undefined, "ऊपर का नाम सही चुनें", { field: "parentId" });
      }
      parentId = parent.parentId;
    }
    if (row && row.slug !== input.slug) {
      if (alias) await tx.subjectSlug.delete({ where: key });
      await tx.subjectSlug.create({ data: { kind: row.kind, slug: row.slug, subjectId: row.id } });
    }
    if (affiliations) {
      const organisations = [...new Set(affiliations.map(({ organisationId }) => organisationId))];
      const records = new Set(affiliations.map(({ organisationId, role, startsOn }) => JSON.stringify([organisationId, role, startsOn])));
      if (records.size !== affiliations.length || await tx.subject.count({ where: {
        kind: "ORGANISATION", id: { in: organisations },
      } }) !== organisations.length) {
        throw new ApiError("VALIDATION", undefined, "संस्था, काम और उसकी तारीखें देखें", { field: "affiliations" });
      }
    }
    const nameEn = input.nameEn ?? row?.nameEn ?? "";
    const aliasTerms = [...new Set([...input.aliases, nameEn].map((value) => value.toLowerCase().replace(/\s+/g, " ")).filter(Boolean))];
    const data = { ...input, aliasTerms };
    const result = id
      ? await tx.subject.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
      : await tx.subject.create({ data });
    if (affiliations) {
      await tx.subjectAffiliation.deleteMany({ where: { personId: result.id } });
      await tx.subjectAffiliation.createMany({ data: affiliations.map((item) => ({ ...item, personId: result.id })) });
    }
    return { result, audit: { action, resourceType: "Subject", resourceId: result.id } };
  });
}

export function mergeSubjects(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = subjectMove.parse(body);
  const action = "subject.merge";
  return runCommand({
    name: action, actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx, actor) => {
    await lockSubjects(tx);
    const { source, target, children, previousMerges } = await mergeImpact(tx, actor, id, input.targetId);
    assertVersion(source.version, input.expectedVersion);
    assertVersion(target.version, input.targetVersion);
    if (children || previousMerges) throw new ApiError("BLOCKED", undefined, "पहले नीचे जुड़े नाम या पिछला मिलान ठीक करें");
    // Keep original story links so undo also restores links added since the merge.
    await tx.subject.update({ where: { id }, data: { mergedIntoId: target.id, version: { increment: 1 } } });
    await tx.subject.update({ where: { id: target.id }, data: { version: { increment: 1 } } });
    const result = await tx.subjectMerge.create({ data: { sourceId: id, targetId: target.id, createdAt: clock.now() } });
    return { result, audit: { action, resourceType: "Subject", resourceId: id, diff: { targetId: target.id, mergeId: result.id } } };
  });
}

export function undoSubjectMerge(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = subjectUndo.parse(body);
  const action = "subject.undo-merge";
  return runCommand({
    name: action, actorId: session.actor.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await lockSubjects(tx);
    const merge = await tx.subjectMerge.findUnique({ where: { id }, include: { source: true } });
    if (!merge) throw new ApiError("NOT_FOUND");
    assertVersion(merge.source.version, input.expectedVersion);
    if (merge.undoneAt || merge.source.mergedIntoId !== merge.targetId) throw new ApiError("ILLEGAL_TRANSITION", undefined, "यह मिलान पहले ही वापस लिया जा चुका है");
    await tx.subject.update({ where: { id: merge.sourceId }, data: { mergedIntoId: null, version: { increment: 1 } } });
    await tx.subject.update({ where: { id: merge.targetId }, data: { version: { increment: 1 } } });
    const result = await tx.subjectMerge.update({ where: { id }, data: { undoneAt: clock.now() } });
    return { result, audit: { action, resourceType: "Subject", resourceId: merge.sourceId, diff: { mergeId: id } } };
  });
}
