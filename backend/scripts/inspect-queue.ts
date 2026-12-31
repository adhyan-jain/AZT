import { assertLocalEnv } from "../src/lib/envGuard";
import { jobHealth, jobs } from "../src/modules/operations/queries";
import { jobFilter } from "../src/modules/operations/schemas";
import prisma from "../src/utils/prisma";

async function main() {
  assertLocalEnv();
  const [state, kind, before] = process.argv.slice(2).map((arg) => arg === "-" ? undefined : arg);
  const filter = jobFilter.parse({ state, kind, before });
  console.log(JSON.stringify({ ...await jobs(prisma, filter), health: await jobHealth(prisma) }, null, 2));
}
main().catch(() => {
  console.error("Queue inspection failed. Check local configuration and filters.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
