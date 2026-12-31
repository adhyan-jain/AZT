import { log } from "@/lib/logger";
import { jobHealth } from "./queries";
import { z } from "zod";
import type { Job } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { runCommand, writeAudit } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { claim, complete, fail } from "@/jobs/queue";
import { pruneAnalytics } from "@/modules/analytics/commands";
import { can } from "@/policy";
import prisma from "@/utils/prisma";
import { authorizeJob } from "./commands";
import { lockOrphan, oldObject, removeObject } from "./orphans";
import { mediaName } from "./schemas";
import { privacyRetention, retainPrivateData } from "./retention";
import { editorialDate } from "./settings";

const purge = "operations.media.purge";
const retention = "analytics.retention";

export function purgeMedia(job: Job, worker: string, storage = { inspect: oldObject, remove: removeObject }) {
  const name = mediaName.parse((job.payload as { name?: unknown }).name);
  return runCommand({ name: purge, actorId: null, ctx: { correlationId: `job-${job.id}` }, input: { name }, timeout: 60_000,
    authorize: async (tx) => {
      authorizeJob();
      const user = job.createdById === null ? null : await tx.user.findUnique({ where: { id: job.createdById }, include: { grants: true } });
      return !!user && can({ ...user, type: "user", mfaPending: false }, "ops.manage").allowed;
    },
  }, async (tx, allowed) => {
    const asset = allowed ? await lockOrphan(tx, name).catch((err: unknown) => {
      if (err instanceof ApiError && err.code === "BLOCKED") return undefined;
      throw err;
    }) : undefined;
    const owned = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "Job" WHERE id = ${job.id}
      AND "leasedBy" = ${worker} AND status = 'RUNNING' AND "leaseUntil" > ${clock.now()} FOR UPDATE`;
    if (!owned.length) throw new ApiError("CONFLICT");
    let removed = false;
    if (asset !== undefined) {
      const names = asset ? [...new Set([asset.objectName, ...asset.versions.map(({ objectName }) => objectName)])] : [name];
      const etags = await Promise.all(names.map((key) => storage.inspect(key)));
      await Promise.all(names.map((key, i) => storage.remove(key, etags[i])));
      if (asset) await tx.mediaAsset.update({ where: { name }, data: { purgedAt: clock.now(), revokedAt: clock.now(), version: { increment: 1 } } });
      removed = !!asset || etags.some(Boolean);
    }
    if (!await complete(tx, job.id, worker, allowed ? undefined : "काम माँगने वाले की अनुमति अब नहीं है।")) {
      throw new ApiError("CONFLICT");
    }
    return { result: removed, audit: { action: removed ? purge : `${purge}.skipped`, resourceType: "Media", resourceId: name } };
  });
}

async function recordDeadJobs() {
  const dead = await prisma.$queryRaw<{ id: number; finishedAt: Date | null }[]>`
    SELECT id, "finishedAt" FROM "Job" WHERE status = 'DEAD'
      AND ("deadNotifiedAt" IS NULL OR "deadNotifiedAt" < "finishedAt")
    ORDER BY id LIMIT 50`;
  for (const job of dead) {
    await runCommand({ name: "operations.job.dead", actorId: null, input: job.id,
      ctx: { correlationId: `job-${job.id}` }, authorize: async () => authorizeJob() }, async (tx) => {
      const changed = await tx.$executeRaw`
        UPDATE "Job" SET "deadNotifiedAt" = ${clock.now()} WHERE id = ${job.id} AND status = 'DEAD'
        AND "finishedAt" IS NOT DISTINCT FROM ${job.finishedAt}::timestamp
        AND ("deadNotifiedAt" IS NULL OR "deadNotifiedAt" < "finishedAt")`;
      if (changed) {
        const failed = await tx.job.findUniqueOrThrow({ where: { id: job.id }, select: { type: true, payload: true, createdById: true } });
        if (failed.type === "article.release") {
          const payload = z.object({ articleId: z.number().int().positive() }).safeParse(failed.payload);
          if (payload.success) await writeAudit(tx, null, `job-${job.id}`, { action: "article.schedule.blocked", resourceType: "Article",
            resourceId: payload.data.articleId, diff: { scheduledById: failed.createdById } });
        } else if (failed.type === "site.activate") {
          const payload = z.object({ revisionId: z.number().int().positive() }).safeParse(failed.payload);
          if (payload.success) await writeAudit(tx, null, `job-${job.id}`, { action: "site.schedule.blocked", resourceType: "SiteRevision",
            resourceId: payload.data.revisionId });
        }
      }
      return { result: null, audit: { action: changed ? "operations.job.dead" : "operations.job.dead.skipped", resourceType: "Job", resourceId: job.id } };
    });
  }
}

let pulseAt = 0;
export async function runOperations(worker: string, maintain: boolean) {
  const now = clock.now();
  if (maintain && (!pulseAt || +now < pulseAt || +now - pulseAt >= 60_000)) {
    const day = editorialDate(now);
    await runCommand({ name: "operations.heartbeat", actorId: null, input: {}, ctx: { correlationId: worker },
      authorize: async () => authorizeJob() }, async (tx) => {
      await tx.workerStatus.upsert({ where: { kind: "api" }, create: { kind: "api", heartbeatAt: now }, update: { heartbeatAt: now } });
      await tx.job.createMany({ data: [retention, privacyRetention].map((type) => ({
        type, dedupeKey: `${type}:${day}`, createdAt: now, updatedAt: now, runAfter: now,
      })), skipDuplicates: true });
      return { result: null, audit: null };
    });
    pulseAt = +now;
    const health = await jobHealth(prisma);
    if (health.staleJobs || health.overduePublications || health.missedPublications) log("warn", "jobs.check.overdue", health);
  }
  await recordDeadJobs();
  for (;;) {
    const job = await claim(prisma, [purge, retention, privacyRetention], worker);
    if (!job) return;
    try {
      if (job.type === purge) await purgeMedia(job, worker);
      else if (job.type === privacyRetention) await retainPrivateData(job.id, worker);
      else await runCommand({ name: retention, actorId: null, ctx: { correlationId: `job-${job.id}` }, input: {},
        authorize: async () => authorizeJob() }, async (tx) => {
        if (!await complete(tx, job.id, worker)) throw new ApiError("CONFLICT");
        const count = await pruneAnalytics(tx);
        return { result: null, audit: { action: retention, resourceType: "AnalyticsDaily", diff: { count } } };
      });
    } catch {
      await fail(prisma, job.id, worker, "काम पूरा नहीं हुआ");
    }
  }
}
