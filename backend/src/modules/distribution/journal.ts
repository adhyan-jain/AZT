import { clock } from "@/lib/clock";
import type { Tx } from "@/lib/command";
import type { DistributionAction, DistributionKind } from "@/generated/prisma/client";

type Change = { kind: DistributionKind; objectId: number; action: DistributionAction; issueRevision?: boolean };

export async function lockJournal(tx: Tx) {
  // Serialise writers before allocating IDs so a reader cannot skip an uncommitted event.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('distribution.changes'))`;
}

export async function appendChanges(tx: Tx, ...changes: Change[]) {
  if (!changes.length) return;
  await lockJournal(tx);
  const occurredAt = clock.now();
  await tx.distributionChange.createMany({ data: changes.map((change) => ({ ...change, occurredAt })) });
}
