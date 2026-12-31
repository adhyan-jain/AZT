import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertLocalEnv } from "../src/lib/envGuard";
import { loadSession } from "../src/modules/auth/session";
import { idParam, invitationToken } from "../src/modules/auth/schemas";
import { retryRun } from "../src/modules/extraction/commands";
import prisma from "../src/utils/prisma";

async function main() {
  assertLocalEnv();
  const [id, confirm] = process.argv.slice(2);
  const runId = idParam.parse(id);
  if (confirm !== "--retry-failed") throw new Error();
  const token = invitationToken.parse(readFileSync(0, "utf8").trim());
  const session = await loadSession(token);
  if (!session) throw new Error();
  await retryRun(session, runId, { correlationId: randomUUID() });
  console.log("Authorized import retry queued.");
}
main().catch(() => {
  console.error("Import replay failed. Supply a run ID, --retry-failed, and a live staff session on stdin.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
