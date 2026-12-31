import prisma from "@/utils/prisma";
import { closeDeadImports } from "./imports";
import { releaseDueArticles } from "@/modules/stories/schedule";
import { eraseSubmissionFiles } from "@/modules/submissions/jobs";
import { runSiteJobs } from "@/modules/site/links";
import { reap } from "./queue";
import { runOperations } from "@/modules/operations/jobs";

const POLL_MS = 5_000;

// The worker leaves a file CHECKING when its job runs out of attempts.
async function rejectFailedPreparations() {
  const dead = await prisma.job.findMany({
    where: { type: "edition.prepare", status: "DEAD" },
    select: { dedupeKey: true },
  });
  for (const { dedupeKey } of dead) {
    const id = Number(dedupeKey.split(":")[1]);
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) continue;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "EditionFile" WHERE id = ${id} FOR UPDATE`;
      if (!(await tx.job.count({ where: { dedupeKey, status: "DEAD" } }))) return;
      const files = await tx.editionFile.updateManyAndReturn({
        where: { state: "CHECKING", id },
        data: {
          state: "REJECTED",
          validation: "REJECTED",
          issues: [{
            code: "PREPARE_FAILED", severity: "error", message: "The file could not be processed. Try again.",
            messageHi: "फ़ाइल तैयार नहीं हुई। फिर कोशिश करें।", page: null,
          }],
        },
        select: { exportForId: true },
      });
      const sources = files.flatMap((file) => file.exportForId ?? []);
      if (sources.length) await tx.importRun.updateMany({
        where: { editionFileId: { in: sources }, state: "PREFLIGHT" },
        data: { state: "NEEDS_EXPORT" },
      });
    });
  }
}

export async function runDueJobs(maintain = false) {
  await reap(prisma);
  await rejectFailedPreparations();
  await closeDeadImports();
  await eraseSubmissionFiles(`node-${process.pid}`);
  await releaseDueArticles(`node-${process.pid}`);
  await runSiteJobs(`node-${process.pid}`);
  await runOperations(`node-${process.pid}`, maintain);
}

export function startJobRunner() {
  const tick = async () => {
    try {
      await runDueJobs(true);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error("job runner:", error);
    }
    setTimeout(tick, POLL_MS).unref();
  };
  void tick();
}
