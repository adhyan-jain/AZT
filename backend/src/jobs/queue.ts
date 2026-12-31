import { Prisma, type Job, type PrismaClient } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";

// Same table and rules as the SQL in docs/jobs.md, which the Python worker uses.
export const LEASE_MS = 120_000;
export const BACKOFF_MS = 30_000;

type Db = Prisma.TransactionClient | PrismaClient;

const leaseEnd = (now: Date) => new Date(now.getTime() + LEASE_MS);
const held = (id: number, workerId: string) => ({ id, leasedBy: workerId, status: "RUNNING" as const });

/**
 * Adds a job, or re-queues the one with the same dedupeKey from scratch. A job
 * that a worker holds right now is left alone.
 */
export async function enqueue(
  db: Db,
  job: {
    type: string;
    dedupeKey: string;
    payload: Prisma.InputJsonValue;
    runAfter?: Date;
    createdById?: number;
  },
): Promise<void> {
  const now = clock.now();
  const runAfter = job.runAfter ?? now;
  const createdById = job.createdById ?? null;
  await db.$executeRaw`
    INSERT INTO "Job" (type, "dedupeKey", payload, "runAfter", "createdById", "createdAt", "updatedAt")
    VALUES (${job.type}, ${job.dedupeKey}, ${JSON.stringify(job.payload)}::jsonb, ${runAfter}, ${createdById}, ${now}, ${now})
    ON CONFLICT ("dedupeKey") DO UPDATE SET
      status = 'QUEUED', payload = EXCLUDED.payload, attempts = 0, "runAfter" = EXCLUDED."runAfter",
      "createdById" = EXCLUDED."createdById", "leasedBy" = NULL, "leaseUntil" = NULL, "heartbeatAt" = NULL,
      "lastError" = NULL, "finishedAt" = NULL, "updatedAt" = EXCLUDED."updatedAt"
    WHERE "Job".status <> 'RUNNING' OR "Job"."leaseUntil" < ${now}`;
}

/** Takes the oldest due job, or one whose lease expired. */
export async function claim(db: Db, types: string[], workerId: string): Promise<Job | null> {
  const now = clock.now();
  const [job] = await db.$queryRaw<Job[]>`
    WITH next AS (
      SELECT id FROM "Job"
      WHERE type IN (${Prisma.join(types)}) AND attempts < "maxAttempts"
        AND ((status = 'QUEUED' AND "runAfter" <= ${now}) OR (status = 'RUNNING' AND "leaseUntil" < ${now}))
      ORDER BY "runAfter", id
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE "Job" SET status = 'RUNNING', attempts = attempts + 1, "leasedBy" = ${workerId},
      "leaseUntil" = ${leaseEnd(now)}, "heartbeatAt" = ${now}, "updatedAt" = ${now}
    FROM next WHERE "Job".id = next.id
    RETURNING "Job".*`;
  return job ?? null;
}

/** False means the lease was lost: stop working on the job. */
export async function heartbeat(db: Db, id: number, workerId: string): Promise<boolean> {
  const now = clock.now();
  const { count } = await db.job.updateMany({
    where: held(id, workerId),
    data: { leaseUntil: leaseEnd(now), heartbeatAt: now },
  });
  return count === 1;
}

export async function complete(db: Db, id: number, workerId: string, cancelledReason?: string): Promise<boolean> {
  const now = clock.now();
  const { count } = await db.job.updateMany({
    where: { ...held(id, workerId), leaseUntil: { gt: now } },
    data: { status: cancelledReason ? "CANCELLED" : "SUCCEEDED", leasedBy: null, leaseUntil: null,
      finishedAt: now, lastError: cancelledReason ?? null },
  });
  return count === 1;
}

/** Re-queues with exponential backoff, or marks DEAD after the last attempt. */
export async function fail(db: Db, id: number, workerId: string, error: string): Promise<boolean> {
  const job = await db.job.findFirst({ where: held(id, workerId) });
  if (!job) return false;
  const now = clock.now();
  const dead = job.attempts >= job.maxAttempts;
  const { count } = await db.job.updateMany({
    where: held(id, workerId),
    data: {
      status: dead ? "DEAD" : "QUEUED",
      runAfter: new Date(now.getTime() + BACKOFF_MS * 2 ** job.attempts),
      lastError: error.slice(0, 2000),
      leasedBy: null,
      leaseUntil: null,
      finishedAt: dead ? now : null,
    },
  });
  return count === 1;
}

/** A worker that died on its last attempt leaves no one to mark the job DEAD. */
export async function reap(db: Db): Promise<void> {
  const now = clock.now();
  await db.$executeRaw`
    UPDATE "Job" SET status = 'DEAD', "leasedBy" = NULL, "leaseUntil" = NULL,
      "lastError" = COALESCE("lastError", 'lease expired'), "finishedAt" = ${now}, "updatedAt" = ${now}
    WHERE status = 'RUNNING' AND "leaseUntil" < ${now} AND attempts >= "maxAttempts"`;
}

export async function cancel(db: Db, dedupeKey: string): Promise<void> {
  await db.job.updateMany({
    where: { dedupeKey, status: "QUEUED" },
    data: { status: "CANCELLED", finishedAt: clock.now() },
  });
}
