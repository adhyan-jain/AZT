import type { Job } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { Tx, writeAudit } from "@/lib/command";
import { claim, complete, fail } from "@/jobs/queue";
import { can } from "@/policy";
import { blockers, contentHash, lockArticle, moveRevision, publish, storyResource } from "./model";

type Payload = { articleId: number; revisionId: number; publishAt: string };

/** Why the person who scheduled it could no longer publish it, or what else is wrong. */
async function problem(tx: Tx, article: Awaited<ReturnType<typeof lockArticle>>) {
  const revision = article.workingRevision!;
  const user = revision.scheduledById
    ? await tx.user.findUnique({ where: { id: revision.scheduledById }, include: { grants: true } })
    : null;
  if (!user) return "The person who scheduled it no longer has an account";
  const actor = { type: "user" as const, ...user, mfaPending: false };
  const resource = storyResource(article);
  const needed = article.publication === "LIVE" ? (["publication.publish", "publication.correct"] as const) : (["publication.publish"] as const);
  if (!needed.every((p) => can(actor, p, resource).allowed)) return "The person who scheduled it may no longer publish it";
  if (contentHash(revision) !== revision.contentHash) return "The text changed after approval";
  const found = await blockers(tx, article.id, revision);
  if (found.length) return found.map((b) => b.message).join("; ");
  return null;
}

async function releaseScheduled(tx: Tx, job: Job) {
  const { articleId, revisionId, publishAt } = job.payload as Payload;
  if (!(await tx.article.count({ where: { id: articleId } }))) return;
  const article = await lockArticle(tx, articleId);
  if (article.deletedAt) return;
  const revision = article.workingRevision;
  // Cancelled or rescheduled since this job was queued.
  if (revision?.id !== revisionId || revision.state !== "SCHEDULED") return;
  if (revision.scheduledFor?.toISOString() !== publishAt || revision.scheduledFor > clock.now()) return;

  const reason = await problem(tx, article);
  if (reason) {
    await moveRevision(tx, revision, "APPROVED", { scheduledFor: null, reviewReason: reason });
  } else {
    await publish(tx, article, revision, revision.scheduledById, revision.correctionNote);
  }
  await tx.article.update({ where: { id: articleId }, data: { version: { increment: 1 } } });
  await writeAudit(tx, null, `job-${job.id}`, {
    action: reason ? "article.schedule.blocked" : "article.release",
    resourceType: "Article",
    resourceId: articleId,
    reason: reason ?? undefined,
    diff: { revisionId, scheduledById: revision.scheduledById },
  });
}

export async function releaseDueArticles(workerId: string) {
  for (;;) {
    const job = await claim(prisma, ["article.release"], workerId);
    if (!job) return;
    try {
      await prisma.$transaction(async (tx) => {
        await releaseScheduled(tx, job);
        if (!(await complete(tx, job.id, workerId))) throw new Error("lease lost");
      });
    } catch (error) {
      await fail(prisma, job.id, workerId, String(error));
    }
  }
}
