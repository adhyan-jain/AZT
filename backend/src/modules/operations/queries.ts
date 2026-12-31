import { open } from "node:fs/promises";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/command";
import { clock } from "@/lib/clock";
import { mediaName, jobFilter } from "./schemas";
import { featureFlags, editorialDate, settings } from "./settings";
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
  const [config, usage, workers, storage, backup] = await Promise.all([
    settings(db),
    db.extractionUsage.findUnique({ where: { date: new Date(editorialDate(clock.now())) } }),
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
  ]);
  return { config, checkedAt: Date.now(), usedToday: usage?.pages ?? 0, featureFlags, backup, aiProviders: [],
    workers: workers.map(({ cacheBytes, ...worker }) => ({ ...worker, cacheBytes: cacheBytes === null ? null : Number(cacheBytes) })),
    storage: storage.map(({ prefix, bytes, unknown }) => ({ prefix, bytes: Number(bytes), unknown: Number(unknown) })),
  };
}

export const orphans = (db: Tx, after: unknown) => orphanReport(db, z.union([mediaName, z.literal("storage"), z.string().regex(/^storage:[^\u0000]{1,1000}$/u)]).optional().parse(after) ?? null);
