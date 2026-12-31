import { claim, complete, fail } from "@/jobs/queue";
import prisma from "@/utils/prisma";
import { deleteFiles } from "./files";

export async function eraseSubmissionFiles(worker: string) {
  const job = await claim(prisma, ["submission.erase-files"], worker);
  if (!job) return;
  const { keys } = job.payload as { keys: string[] };
  try {
    await deleteFiles(keys);
    await complete(prisma, job.id, worker);
  } catch {
    await fail(prisma, job.id, worker, "Private submission files could not be deleted");
  }
}
