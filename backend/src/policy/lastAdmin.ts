import type { Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";

// Every change that can remove an admin takes this lock first, so two
// concurrent changes cannot each see the other admin as still active.
export async function lockAdminSet(tx: Tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('azt:admin-set'))`;
}

export async function assertAnotherActiveAdmin(tx: Tx, userId: number) {
  const others = await tx.user.count({ where: { role: "ADMIN", status: "ACTIVE", id: { not: userId } } });
  if (others === 0) {
    throw new ApiError("BLOCKED", "This is the last active admin", "यह आख़िरी सक्रिय व्यवस्थापक है");
  }
}
