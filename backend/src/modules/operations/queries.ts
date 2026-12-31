import { open } from "node:fs/promises";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { LEASE_MS } from "@/jobs/queue";
import { publicIssueWhere } from "@/modules/issues/model";
import { clock } from "@/lib/clock";
import { mediaName, jobFilter } from "./schemas";
import { featureFlags, editorialDate, issueWindow, settings } from "./settings";
import { orphanReport } from "./orphans";

const backupRecord = z.strictObject({ finishedAt: z.iso.datetime(), bytes: z.number().int().positive() });

async function backupStatus() {
  try {
    const path = process.env.BACKUP_STATUS_FILE ?? "backups/status.json";
    const file = await open(path);
    try {
      if ((await file.stat()).size > 4096) return { state: "unavailable" as const };
      const { bytesRead, buffer } = await file.read(Buffer.alloc(4096), 0, 4096, 0);
      return { state: "recorded" as const, ...backupRecord.parse(JSON.parse(buffer.toString("utf8", 0, bytesRead))) };
    } finally {
      await file.close();
    }
  } catch (error) {
    return { state: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" as const : "unavailable" as const };
  }
}

const errors: Record<string, string> = {
  "lease expired": "काम करने वाले की समय सीमा बीत गई",
  "MemoryError": "मेमोरी कम पड़ गई",
  "TimeoutError": "समय सीमा बीत गई",
  "FileNotFoundError": "फ़ाइल नहीं मिली",
  "OSError": "फ़ाइल पढ़ने या लिखने में दिक्कत",
  "WorkerError BAD_PDF": "PDF सही नहीं है",
  "WorkerError OUT_OF_MEMORY": "मेमोरी कम पड़ गई",
  "WorkerError OCR_TIMEOUT": "पन्ना पढ़ने की समय सीमा बीत गई",
};
export const safeJobError = (error: string | null) => error ? (Object.prototype.hasOwnProperty.call(errors, error) ? errors[error] : "काम पूरा नहीं हुआ") : null;

export async function jobs(db: Tx, filter: z.infer<typeof jobFilter>) {
  const where: Prisma.JobWhereInput = { status: filter.state, type: filter.kind ? { contains: filter.kind, mode: "insensitive" } : undefined,
    id: filter.before ? { lt: filter.before } : undefined };
  const [rows, counts] = await Promise.all([
    db.job.findMany({ where, take: 51, orderBy: { id: "desc" }, select: {
      id: true, type: true, status: true, attempts: true, maxAttempts: true, createdAt: true, finishedAt: true, lastError: true,
    } }),
    db.job.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return { data: rows.slice(0, 50).map((row) => ({ ...row, ageSeconds: Math.max(0, Math.floor((+clock.now() - +row.createdAt) / 1000)),
    lastError: safeJobError(row.lastError) })), before: rows.length > 50 ? rows[49].id : null,
    counts: counts.map(({ status, _count }) => ({ status, count: _count._all })) };
}

export async function operations(db: Tx) {
  const now = clock.now();
  const config = await settings(db);
  const { start } = issueWindow(now, config.issueDay);
  const grace = new Date(now.getTime() - LEASE_MS);
  const [usage, workers, storage, backup, health, currentIssue, overdueStories, waitingJobs] = await Promise.all([
    db.extractionUsage.findUnique({ where: { date: new Date(editorialDate(now)) } }),
    db.workerStatus.findMany({ orderBy: { kind: "asc" } }),
    db.$queryRaw<{ prefix: string; bytes: bigint; unknown: bigint }[]>`
      SELECT 'editions/' prefix, COALESCE(SUM(size), 0)::bigint bytes, COUNT(*) FILTER (WHERE size IS NULL) unknown
        FROM "EditionFile" WHERE state IN ('CHECKING', 'READY', 'REJECTED', 'REPLACED') AND "uploadId" IS NULL
      UNION ALL
      SELECT 'submissions/', COALESCE(SUM(size), 0)::bigint, 0::bigint FROM "SubmissionAttachment"
      UNION ALL
      SELECT 'events/', COALESCE(SUM(size), 0)::bigint, COUNT(*) FILTER (WHERE size IS NULL) FROM "EventAsset"
      UNION ALL
      SELECT 'media/', COALESCE(SUM(v.size), 0)::bigint,
        COUNT(*) FILTER (WHERE v.size IS NULL)
        FROM "MediaAsset" a LEFT JOIN "MediaVersion" v ON v."assetName" = a.name WHERE a."purgedAt" IS NULL`,
    backupStatus(),
    jobHealth(db, now),
    db.edition.count({ where: { ...publicIssueWhere, special: false, startDate: { lte: now }, endDate: { gt: now } } }),
    db.article.count({ where: { deletedAt: null, workingRevision: { state: "SCHEDULED", scheduledFor: { lt: grace } } } }),
    db.job.count({ where: { status: "QUEUED", runAfter: { lt: grace } } }),
  ]);
  return { config, checkedAt: now.getTime(), health: {
    ...health, issueDueSince: currentIssue ? null : start, overdueStories, waitingJobs,
  }, usedToday: usage?.pages ?? 0, featureFlags, backup, aiProviders: [],
    workers: workers.map(({ cacheBytes, ...worker }) => ({ ...worker, cacheBytes: cacheBytes === null ? null : Number(cacheBytes) })),
    storage: storage.map(({ prefix, bytes, unknown }) => ({ prefix, bytes: Number(bytes), unknown: Number(unknown) })),
  };
}

export const orphans = (db: Tx, after: unknown) => orphanReport(db, z.union([mediaName, z.literal("storage"), z.string().regex(/^storage:[^\u0000]{1,1000}$/u)]).optional().parse(after) ?? null);

export async function jobHealth(db: Tx, now = clock.now()) {
  const overdue = new Date(+now - 5 * 60_000);
  const [staleJobs, overduePublications, missed] = await Promise.all([
    db.job.count({ where: { status: "RUNNING", OR: [{ leaseUntil: { lte: now } }, { leaseUntil: null }] } }),
    db.job.count({ where: {
      type: { in: ["article.release", "site.activate"] }, status: { in: ["QUEUED", "RUNNING"] }, runAfter: { lte: overdue },
    } }),
    db.$queryRaw<{ count: number }[]>`
      SELECT (
        (SELECT count(*) FROM "ArticleRevision" r JOIN "Article" a ON a."workingRevisionId" = r.id
          WHERE r.state = 'SCHEDULED' AND r."scheduledFor" <= ${overdue} AND a."deletedAt" IS NULL
            AND NOT EXISTS (SELECT 1 FROM "Job" j WHERE j.type = 'article.release'
              AND j.status IN ('QUEUED', 'RUNNING') AND j.payload->>'revisionId' = r.id::text
              AND j.payload->>'publishAt' = to_char(r."scheduledFor", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
        +
        (SELECT count(*) FROM "SiteRevision" r
          LEFT JOIN "SiteDocument" d ON d.key = r."documentKey"
          LEFT JOIN "StaticPage" p ON p.slug = r."pageSlug"
          WHERE r.state = 'DRAFT' AND r."activateAt" <= ${overdue}
            AND r.version = COALESCE(d.version, p.version)
            AND NOT EXISTS (SELECT 1 FROM "Job" j WHERE j."dedupeKey" = 'site.activate:' || r.id
              AND j.status IN ('QUEUED', 'RUNNING')))
      )::int AS count`,
  ]);
  return { staleJobs, overduePublications, missedPublications: missed[0].count };
}
