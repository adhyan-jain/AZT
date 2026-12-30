import { CommandContext, runCommand, Tx } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { canTransition } from "@/lib/machines/user";
import { assertAnotherActiveAdmin, can, lockAdminSet, Permission, UserActor } from "@/policy";
import { revokeSessions } from "@/modules/auth/session";
import { userFields } from "./queries";
import { roleInput, statusInput } from "./schemas";

// Takes the admin lock, then re-reads the actor: their rights may have been
// removed while this request was waiting.
async function authorise(tx: Tx, actor: UserActor, permission: Permission, email: string) {
  await lockAdminSet(tx);
  const current = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, include: { grants: true } });
  const now: UserActor = { ...actor, role: current.role, status: current.status, grants: current.grants };
  const decision = can(now, permission);
  if (!decision.allowed) throw new ApiError("FORBIDDEN", decision.reason, decision.reasonHi);

  const target = await tx.user.findUnique({ where: { email } });
  if (!target) {
    throw new ApiError(
      "NOT_FOUND",
      "No account with that email yet — they need to sign up first, then you can promote them.",
      "इस ईमेल से कोई खाता नहीं है — पहले साइन अप करना होगा।",
    );
  }
  // A delegated user manager must not be able to touch admins.
  if (target.role === "ADMIN" && now.role !== "ADMIN") throw new ApiError("FORBIDDEN");
  return { target, actorRole: now.role };
}

const ownAccess = () =>
  new ApiError("BLOCKED", "You can't remove your own admin access.", "आप अपनी ही व्यवस्थापक पहुँच नहीं हटा सकते।");

export function setUserRole(actor: UserActor, body: unknown, ctx: CommandContext) {
  const input = roleInput.parse(body);
  return runCommand({ name: "user.role.set", actorId: actor.id, input, ctx }, async (tx) => {
    const { target, actorRole } = await authorise(tx, actor, "role.manage", input.email);
    if (input.role === "ADMIN" && actorRole !== "ADMIN") throw new ApiError("FORBIDDEN");
    if (target.role === "ADMIN" && input.role !== "ADMIN") {
      if (target.id === actor.id) throw ownAccess();
      await assertAnotherActiveAdmin(tx, target.id);
    }
    const overridden = input.role === "ADMIN" && target.role !== "ADMIN" && !target.emailVerifiedAt;
    if (overridden && !(input.overrideUnverifiedEmail && input.reason)) {
      throw new ApiError(
        "BLOCKED",
        "Nobody has proven they own this email address. Ask them to sign in with Google, or override with a reason.",
        "इस ईमेल का स्वामित्व सिद्ध नहीं है। उनसे Google से साइन इन करने को कहें, या कारण लिखकर अपवाद लागू करें।",
        { requires: "overrideUnverifiedEmail" },
      );
    }
    const result = await tx.user.update({
      where: { id: target.id },
      data: { role: input.role },
      select: userFields,
    });
    return {
      result,
      audit: {
        action: "user.role.set",
        resourceType: "User",
        resourceId: target.id,
        reason: input.reason,
        diff: { role: { from: target.role, to: input.role }, ...(overridden ? { unverifiedEmailOverride: true } : {}) },
      },
    };
  });
}

export function setUserStatus(actor: UserActor, body: unknown, ctx: CommandContext) {
  const input = statusInput.parse(body);
  return runCommand({ name: "user.status.set", actorId: actor.id, input, ctx }, async (tx) => {
    const { target } = await authorise(tx, actor, "user.manage", input.email);
    if (!canTransition(target.status, input.status)) throw new ApiError("ILLEGAL_TRANSITION");
    if (input.status !== "ACTIVE") {
      if (target.id === actor.id) throw ownAccess();
      if (target.role === "ADMIN") await assertAnotherActiveAdmin(tx, target.id);
    }
    const result = await tx.user.update({
      where: { id: target.id },
      data: { status: input.status },
      select: userFields,
    });
    // Leaving or returning to ACTIVE always needs a fresh sign-in.
    await revokeSessions(tx, target.id);
    return {
      result,
      audit: {
        action: "user.status.set",
        resourceType: "User",
        resourceId: target.id,
        reason: input.reason,
        diff: { status: { from: target.status, to: input.status } },
      },
    };
  });
}
