import type { ScopeType } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { grantedBy, isLive, type PresetGrant, type UserActor } from "@/policy";

type Scope = { scopeType: ScopeType; scopeId: string | null };

const covers = (wider: Scope, scope: Scope) =>
  wider.scopeType === "GLOBAL" || (wider.scopeType === scope.scopeType && wider.scopeId === scope.scopeId);

// Two different scope types can apply to the same resource.
const overlaps = (a: Scope, b: Scope) => a.scopeType !== b.scopeType || a.scopeId === b.scopeId;

export function canDelegate(actor: UserActor, scope: Scope, rights: readonly PresetGrant[]) {
  if (actor.role === "ADMIN") return true;
  const live = actor.grants.filter((grant) => isLive(grant, clock.now()));
  return rights.every(({ permission, when }) =>
    !live.some((grant) => grant.effect === "DENY" && overlaps(grant, scope)
      && grantedBy(grant).some((right) => right.permission === permission)) &&
    live.some((grant) => grant.effect === "ALLOW" && covers(grant, scope)
      && grantedBy(grant).some((right) => right.permission === permission
        && (!right.when || right.when === when || (right.when === "own" && when === "ownReturned")))),
  );
}

export function assertDelegation(actor: UserActor, scope: Scope, rights: readonly PresetGrant[]) {
  if (!canDelegate(actor, scope, rights)) {
    throw new ApiError("FORBIDDEN", "You cannot assign these permissions in this scope", "आप इस दायरे में ये अनुमतियाँ नहीं दे सकते");
  }
}

export function assertUserTarget(actor: UserActor, target: Pick<UserActor, "role">) {
  if (actor.role !== "ADMIN" && target.role === "ADMIN") {
    // The account is already visible in the users list.
    throw new ApiError("FORBIDDEN");
  }
}
