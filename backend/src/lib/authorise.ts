import { ApiError } from "@/lib/errors";
import { Actor, can, Permission, Resource } from "@/policy";

export function assertCan(actor: Actor, permission: Permission, resource?: Resource) {
  const decision = can(actor, permission, resource);
  if (!decision.allowed) throw new ApiError("FORBIDDEN", decision.reason, decision.reasonHi);
}
