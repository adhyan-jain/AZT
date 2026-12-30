import prisma from "@/utils/prisma";
import { writeAudit } from "@/lib/command";
import { assembleJob, lockRun, runJobs } from "@/modules/extraction/model";
import { enqueue } from "./queue";

/**
 * A worker that dies on an import job's last attempt leaves its page or run
 * unfinished, so nothing would ever close the run.
 */
export async function closeDeadImports() {
  const open = { in: ["QUEUED" as const, "RUNNING" as const] };
  const runs = await prisma.importRun.findMany({ where: { state: open }, select: { id: true } });
  for (const { id } of runs) {
    const dead = { OR: runJobs(id), status: "DEAD" as const };
    if (!(await prisma.job.count({ where: dead }))) continue;
    await prisma.$transaction(async (tx) => {
      const run = await lockRun(tx, id);
      if (run.state !== "QUEUED" && run.state !== "RUNNING") return;
      // Read again under the lock: a retry may have re-queued them.
      const jobs = await tx.job.findMany({ where: dead });
      const note = (action: string, diff?: object) =>
        writeAudit(tx, null, `job-runner-${id}`, { action, resourceType: "ImportRun", resourceId: id, diff });

      if (jobs.some((j) => j.type === "import.assemble")) {
        await tx.importRun.update({ where: { id }, data: { state: "FAILED" } });
        await note("import.run.failed");
        return;
      }
      const numbers = jobs.map((j) => Number(j.dedupeKey.split(":")[2]));
      const { count } = await tx.importPage.updateMany({
        where: { runId: id, pageNumber: { in: numbers }, state: { in: ["PENDING", "RUNNING"] } },
        data: { state: "FAILED", error: "PAGE_JOB_FAILED" },
      });
      if (!count) return;
      await tx.importRun.update({ where: { id }, data: { state: "RUNNING" } });
      await note("import.page.failed", { pages: numbers });
      if (!(await tx.importPage.count({ where: { runId: id, state: { in: ["PENDING", "RUNNING"] } } }))) {
        await enqueue(tx, assembleJob(id));
      }
    });
  }
}
