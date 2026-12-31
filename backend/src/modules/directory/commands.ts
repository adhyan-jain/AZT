import { authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { uniqueSlug } from "@/utils/slugify";
import { directoryInput, directoryUpdate } from "./schemas";

export function createRelease(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = directoryInput.parse(body);
  const action = "directory.create";
  return runCommand({
    name: action, actorId: session.user.id, input, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const { title, description, releaseDate, pdfUrl } = input;
    const slug = input.slug || await uniqueSlug(title, "directory", async (candidate) =>
      !!(await tx.directoryRelease.findUnique({ where: { slug: candidate } })),
    );
    const result = await tx.directoryRelease.create({
      data: { title, slug, description: description || null, releaseDate: releaseDate || null, pdfUrl },
    });
    return { result, audit: { action, resourceType: "DirectoryRelease", resourceId: result.id } };
  });
}

export function updateRelease(session: SessionInfo, id: number, body: unknown, ctx: CommandContext) {
  const input = directoryUpdate.parse(body);
  const action = "directory.update";
  return runCommand({
    name: action, actorId: session.user.id, input: { id, ...input }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    const { title, description, releaseDate, pdfUrl, slug } = input;
    const result = await tx.directoryRelease.update({
      where: { id },
      data: { title, slug: slug || undefined, description: description ?? undefined, releaseDate: releaseDate || undefined, pdfUrl: pdfUrl ?? undefined },
    });
    return { result, audit: { action, resourceType: "DirectoryRelease", resourceId: id } };
  });
}

export function deleteRelease(session: SessionInfo, id: number, ctx: CommandContext) {
  const action = "directory.delete";
  return runCommand({
    name: action, actorId: session.user.id, input: { id }, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
  }, async (tx) => {
    await tx.directoryRelease.delete({ where: { id } });
    return { result: { ok: true }, audit: { action, resourceType: "DirectoryRelease", resourceId: id } };
  });
}
