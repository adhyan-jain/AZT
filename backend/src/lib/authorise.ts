import { ApiError } from "@/lib/errors";
import { Actor, can, Permission, Resource, isStaff } from "@/policy";
import type { Tx } from "@/lib/command";
import { assertMfaSatisfied } from "@/middleware/auth";
import { assertRecentAuth, reloadSession, type SessionInfo } from "@/modules/auth/session";

export function assertCan(actor: Actor, permission: Permission, resource?: Resource) {
  const decision = can(actor, permission, resource);
  if (!decision.allowed) throw new ApiError("FORBIDDEN", decision.reason, decision.reasonHi);
}

export async function authorizeStaff(tx: Tx, session: SessionInfo, permission?: Permission, { recent = false } = {}) {
  const current = await reloadSession(tx, session);
  assertMfaSatisfied(current);
  if (!isStaff(current.actor)) throw new ApiError("FORBIDDEN");
  if (permission) assertCan(current.actor, permission);
  if (recent) assertRecentAuth(current);
  return current.actor;
}
