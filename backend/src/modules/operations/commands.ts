import { z } from "zod";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { RUN_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import { enqueue } from "@/jobs/queue";
import type { SessionInfo } from "@/modules/auth/session";
import { ACTIVE_RUN } from "@/modules/extraction/model";
import { reopenFile } from "@/modules/issues/files";
import { auditCsv } from "./audit";
import { lockOrphan, oldObject } from "./orphans";
import { auditFilter, confirmation, extractionSettings, pruneInput } from "./schemas";
import { reserveExtraction, settings } from "./settings";

const ops = (session: SessionInfo, ctx: CommandContext, name: string, input: unknown) => ({
  name: `operations.${name}`, input, ctx, actorId: session.user.id,
  authorize: (tx: Parameters<typeof authorizeStaff>[0]) => authorizeStaff(tx, session, "ops.manage"),
});

export function exportAudit(session: SessionInfo, raw: unknown, ctx: CommandContext) {
  const filter = auditFilter.parse(raw);
  return runCommand({ name: "audit.export", input: filter, ctx, actorId: session.user.id,
    authorize: (tx) => authorizeStaff(tx, session, "audit.read"), once: true,
  }, async (tx) => ({
    result: await auditCsv(tx, { ...filter, before: undefined }), audit: { action: "audit.export", resourceType: "AuditEvent" },
  }));
}

export function changeJob(session: SessionInfo, id: number, action: "retry" | "cancel", raw: unknown, ctx: CommandContext) {
  const input = confirmation.parse(raw);
  return runCommand(ops(session, ctx, `job.${action}`, { id, ...input }), async (tx) => {
    if (input.confirmation !== String(id)) throw new ApiError("VALIDATION", undefined, "काम का नंबर ठीक से लिखें", [{ path: "confirmation", message: "काम का नंबर लिखें" }]);
    const job = await tx.job.findUnique({ where: { id } });
    if (!job) throw new ApiError("NOT_FOUND");
    const desired = action === "retry" ? "QUEUED" : "CANCELLED";
    const name = `operations.job.${action}`;
    if (job.status === desired && await tx.auditEvent.count({ where: { action: name, resourceType: "Job", resourceId: String(id) } })) {
      return { result: { id, status: desired }, audit: { action: `${name}.unchanged`, resourceType: "Job", resourceId: id } };
    }
    if (job.status !== "DEAD") throw new ApiError("ILLEGAL_TRANSITION", undefined, "केवल रुका हुआ काम बदल सकते हैं");
    if (action === "retry") {
      const payload = z.object({ fileId: z.number().int().positive().optional(), runId: z.number().int().positive().optional(),
        pageNumber: z.number().int().positive().optional() }).parse(job.payload);
      if (job.type === "edition.prepare") {
        const fileId = z.number().int().positive().parse(payload.fileId);
        await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${fileId} FOR UPDATE`;
        const file = await tx.editionFile.findUnique({ where: { id: fileId } });
        if (file?.state === "REJECTED") await reopenFile(tx, file);
      }
      if (job.type === "import.page" || job.type === "import.assemble") {
        const runId = z.number().int().positive().parse(payload.runId);
        const run = await tx.importRun.findUnique({ where: { id: runId }, select: { state: true, editionFileId: true } });
        if (!run) throw new ApiError("NOT_FOUND");
        await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${run.editionFileId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "ImportRun" WHERE id = ${runId} FOR UPDATE`;
        const current = await tx.importRun.findUniqueOrThrow({ where: { id: runId } });
        if (!["QUEUED", "RUNNING", "PARTIAL", "FAILED"].includes(current.state)
          || await tx.importRun.count({ where: { id: { not: runId }, editionFileId: run.editionFileId, state: { in: ACTIVE_RUN } } })) {
          throw new ApiError("BLOCKED", undefined, "यह पन्ना इस निष्कर्षण में फिर नहीं पढ़ सकते");
        }
        if (job.type === "import.page") {
          const pageNumber = z.number().int().positive().parse(payload.pageNumber);
          const page = await tx.importPage.findUnique({ where: { runId_pageNumber: { runId, pageNumber } } });
          if (!page || page.state === "DONE") throw new ApiError("ILLEGAL_TRANSITION");
          await reserveExtraction(tx, 1);
          await tx.importPage.update({ where: { id: page.id }, data: { state: "PENDING", error: null } });
        }
        const state = current.state === "FAILED" ? "QUEUED" : current.state === "PARTIAL" ? "RUNNING" : current.state;
        if (state !== current.state) {
          assertTransition(RUN_TRANSITIONS, current.state, state);
          await tx.importRun.update({ where: { id: runId }, data: { state } });
        }
      }
    }
    const { count } = await tx.job.updateMany({ where: { id, status: "DEAD", updatedAt: job.updatedAt }, data: {
      status: desired, ...(action === "retry" ? { attempts: 0, runAfter: clock.now(), lastError: null,
        leasedBy: null, leaseUntil: null, heartbeatAt: null, finishedAt: null, deadNotifiedAt: null } : { finishedAt: clock.now() }),
    } });
    if (!count) throw new ApiError("CONFLICT", undefined, "काम की स्थिति बदल गई। सूची फिर खोलें");
    return { result: { id, status: desired }, audit: { action: `operations.job.${action}`, resourceType: "Job", resourceId: id,
      diff: { status: { from: job.status, to: desired } } } };
  });
}

export function saveSettings(session: SessionInfo, raw: unknown, ctx: CommandContext) {
  const { version, ...input } = extractionSettings.parse(raw);
  return runCommand(ops(session, ctx, "settings", { version, ...input }), async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('operations.settings'))`;
    const current = await settings(tx);
    if (version !== current.version) throw new ApiError("CONFLICT", undefined, undefined, { currentVersion: current.version });
    const data = { ...input, version: version + 1 };
    return { result: await tx.operationsSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }),
      audit: { action: "operations.settings", resourceType: "OperationsSettings", resourceId: 1, diff: { version: data.version } } };
  });
}

export function queuePrune(session: SessionInfo, raw: unknown, ctx: CommandContext) {
  const { limit } = pruneInput.parse(raw);
  return runCommand(ops(session, ctx, "cache.prune", { limit }), async (tx) => {
    const config = await settings(tx);
    if (limit > config.cachePruneLimit) throw new ApiError("VALIDATION", undefined, "सीमा सेटिंग में तय संख्या से अधिक है", [{ path: "limit", message: "कम संख्या लिखें" }]);
    await enqueue(tx, { type: "operations.cache.prune", dedupeKey: "operations.cache.prune", payload: { limit, days: config.cacheDays }, createdById: session.user.id });
    return { result: { queued: true }, audit: { action: "operations.cache.prune", resourceType: "WorkerStatus", diff: { limit } } };
  });
}

export function queuePurge(session: SessionInfo, name: string, raw: unknown, ctx: CommandContext) {
  const input = confirmation.parse(raw);
  return runCommand(ops(session, ctx, "media.purge.queue", { name, ...input }), async (tx) => {
    if (input.confirmation !== name) throw new ApiError("VALIDATION", undefined, "फ़ाइल का पूरा नाम ठीक से लिखें", [{ path: "confirmation", message: "फ़ाइल का सही नाम लिखें" }]);
    const asset = await lockOrphan(tx, name);
    if (!asset && !await oldObject(name)) throw new ApiError("NOT_FOUND");
    await enqueue(tx, { type: "operations.media.purge", dedupeKey: `operations.media.purge:${name}`, payload: { name }, createdById: session.user.id });
    return { result: { queued: true }, audit: { action: "operations.media.purge.queue", resourceType: "Media", resourceId: name } };
  });
}

export const authorizeJob = () => assertCan({ type: "job", permissions: ["cache.update"] }, "cache.update");
