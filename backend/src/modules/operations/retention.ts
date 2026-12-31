import type { Prisma } from "@/generated/prisma/client";
import { complete } from "@/jobs/queue";
import { clock } from "@/lib/clock";
import { runCommand, type Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { CLOSED_SUBMISSIONS } from "@/lib/machines/submission";
import { afterDays, retentionDays } from "@/lib/retention";
import { eraseSubmissionAttachments } from "@/modules/submissions/commands";
import { redactedEntry } from "@/modules/events/model";
import prisma from "@/utils/prisma";
import { authorizeJob } from "./commands";

export const privacyRetention = "privacy.retention";
const batch = 100;

function eligible(now: Date) {
  const days = retentionDays();
  const before = (date: Date) => ({ lte: date });
  const submission: Prisma.SubmissionWhereInput = {
    kind: { not: "ADVERTISING" }, state: { in: [...CLOSED_SUBMISSIONS] }, redactedAt: null,
    updatedAt: before(afterDays(now, -days.submissions)),
  };
  const entry = (isMinor: boolean): Prisma.EventEntryWhereInput => {
    const cutoff = afterDays(now, -(isMinor ? days.minors : days.entries));
    return { redactedAt: null, isMinor, event: {
      state: { in: ["COMPLETED", "CANCELLED"] }, updatedAt: before(cutoff),
      OR: [{ endsAt: before(cutoff) }, { endsAt: null, startsAt: before(cutoff) }],
    } };
  };
  return { submission, adults: entry(false), minors: entry(true) };
}

export async function retentionImpact(db: Tx) {
  const where = eligible(clock.now());
  const [submissions, entries, minors] = await Promise.all([
    db.submission.count({ where: where.submission }),
    db.eventEntry.count({ where: where.adults }),
    db.eventEntry.count({ where: where.minors }),
  ]);
  return { submissions, entries, minors };
}

export function retainPrivateData(jobId: number, worker: string) {
  return runCommand({ name: privacyRetention, actorId: null, input: {}, ctx: { correlationId: `job-${jobId}` }, timeout: 30_000,
    authorize: async () => authorizeJob(),
  }, async (tx) => {
    const now = clock.now();
    const where = eligible(now);
    if (!await complete(tx, jobId, worker)) throw new ApiError("CONFLICT");
    const submissions = await tx.submission.findMany({ where: where.submission, select: { id: true }, orderBy: { id: "asc" }, take: batch });
    let submissionCount = 0;
    for (const { id } of submissions) {
      const { count } = await tx.submission.updateMany({ where: { id, ...where.submission },
        data: { name: null, phone: null, email: null, title: "", body: "", locality: null, eventDate: null, listingReference: null,
          whatsappOk: false, contactPermission: false, followUpHash: "0".repeat(64), textHash: "", redactedAt: now, updatedAt: now,
          version: { increment: 1 } } });
      if (!count) continue;
      await eraseSubmissionAttachments(tx, id);
      await tx.submissionMessage.deleteMany({ where: { submissionId: id } });
      submissionCount++;
    }
    const entries = await tx.eventEntry.findMany({ where: { OR: [where.adults, where.minors] },
      select: { id: true, eventId: true, isMinor: true }, orderBy: [{ eventId: "asc" }, { id: "asc" }], take: batch });
    let adultCount = 0;
    let minorCount = 0;
    for (const { id, eventId, isMinor } of entries) {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
      const entry = await tx.eventEntry.findFirst({ where: { id, ...(isMinor ? where.minors : where.adults) } });
      if (!entry) continue;
      await tx.eventEntry.update({ where: { id }, data: { ...redactedEntry(entry, now), version: { increment: 1 } } });
      await tx.eventPhoto.updateMany({ where: { cleared: true, entries: { some: { id } } }, data: { cleared: false } });
      if (isMinor) minorCount++;
      else adultCount++;
    }
    if (submissions.length === batch || entries.length === batch) {
      // Keep the lease protocol and process the next batch on a later tick.
      await tx.job.update({ where: { id: jobId }, data: {
        status: "QUEUED", attempts: 0, leasedBy: null, finishedAt: null, runAfter: afterDays(now, 1 / 1440),
      } });
    }
    const result = { submissions: submissionCount, entries: adultCount, minors: minorCount };
    return { result, audit: { action: privacyRetention, resourceType: "Job", resourceId: jobId, diff: result } };
  });
}
