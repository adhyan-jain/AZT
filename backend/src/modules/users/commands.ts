import { AuditEntry, CommandContext, runCommand, Tx } from "@/lib/command";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { randomToken, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import type { Prisma } from "@/generated/prisma/client";
import { canTransition } from "@/lib/machines/user";
import { sameText } from "@/lib/sameText";
import { assertMfaSatisfied } from "@/middleware/auth";
import { assertAnotherActiveAdmin, grantedBy, isLive, lockAdminSet, Permission, ROLES, UserActor } from "@/policy";
import { assertRecentAuth, lockUser, reloadSession, revokeSessions, SessionInfo } from "@/modules/auth/session";
import { assertDelegation, assertUserTarget } from "./access";
import { grantFields, invitationStatus, userFields } from "./queries";
import { grantInput, invitationInput, reasonInput, roleInput, statusInput } from "./schemas";

function manage<T>(
  session: SessionInfo, ctx: CommandContext, name: string, permission: Permission, input: unknown,
  work: (tx: Tx, actor: UserActor) => Promise<{ result: T; audit: AuditEntry }>,
  { once = false, recent = true } = {},
) {
  return runCommand({
    name, actorId: session.user.id, ctx, input, once,
    authorize: async (tx) => {
      await lockAdminSet(tx);
      const current = await reloadSession(tx, session);
      assertMfaSatisfied(current);
      assertCan(current.actor, permission);
      if (recent) assertRecentAuth(current);
      return current.actor;
    },
  }, work);
}

async function targetUser(tx: Tx, actor: UserActor, where: Prisma.UserWhereUniqueInput) {
  const target = await tx.user.findUnique({ where, select: userFields });
  if (!target) throw new ApiError("NOT_FOUND");
  assertUserTarget(actor, target);
  await lockUser(tx, target.id);
  return target;
}

const ownAccess = () =>
  new ApiError("BLOCKED", "You can't remove your own admin access.", "आप अपनी ही व्यवस्थापक पहुँच नहीं हटा सकते।");

export function setUserRole(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = roleInput.parse(body);
  return manage(session, ctx, "user.role.set", "role.manage", input, async (tx, actor) => {
    const target = await targetUser(tx, actor, { email: input.email });
    if (input.role === "ADMIN" && actor.role !== "ADMIN") throw new ApiError("FORBIDDEN");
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
    if (target.role !== input.role) {
      await tx.passwordReset.deleteMany({ where: { OR: [{ userId: target.id }, { issuerId: target.id }] } });
    }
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

export function setUserStatus(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = statusInput.parse(body);
  return manage(session, ctx, "user.status.set", "user.manage", input, async (tx, actor) => {
    const target = await targetUser(tx, actor, { email: input.email });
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
    await tx.passwordReset.deleteMany({ where: { OR: [{ userId: target.id }, { issuerId: target.id }] } });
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

function assertOtherGrants(actor: UserActor, userId: number) {
  if (actor.role !== "ADMIN" && actor.id === userId) {
    throw new ApiError("FORBIDDEN", "You cannot change your own grants", "आप अपनी अनुमतियाँ नहीं बदल सकते");
  }
}

export function addGrant(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext) {
  const input = grantInput.parse(body);
  return manage(session, ctx, "user.grant.add", "role.manage", { userId, ...input }, async (tx, actor) => {
    await targetUser(tx, actor, { id: userId });
    assertOtherGrants(actor, userId);
    const scope = { scopeType: input.scopeType, scopeId: input.scopeId ?? null };
    assertDelegation(actor, scope, ROLES[input.roleKey].grants);
    if (input.expiresAt && input.expiresAt <= clock.now()) {
      throw new ApiError("VALIDATION", "Choose a future expiry", "समाप्ति के लिए आगे की तारीख चुनें");
    }
    const result = await tx.roleGrant.create({
      data: { ...input, ...scope, userId, grantedById: actor.id },
      select: grantFields,
    });
    return {
      result,
      audit: {
        action: "user.grant.add", resourceType: "User", resourceId: userId, reason: input.reason,
        diff: { grantId: result.id, roleKey: result.roleKey, ...scope, effect: result.effect, expiresAt: result.expiresAt?.toISOString() ?? null },
      },
    };
  });
}

export function revokeGrant(session: SessionInfo, grantId: number, body: unknown, ctx: CommandContext) {
  const { reason } = reasonInput.parse(body);
  return manage(session, ctx, "user.grant.revoke", "role.manage", { grantId, reason }, async (tx, actor) => {
    const now = clock.now();
    const grant = await tx.roleGrant.findUnique({ where: { id: grantId } });
    if (!grant || !isLive(grant, now)) throw new ApiError("NOT_FOUND");
    await targetUser(tx, actor, { id: grant.userId });
    assertOtherGrants(actor, grant.userId);
    if (grant.effect === "DENY") assertDelegation(actor, grant, grantedBy(grant));
    await tx.roleGrant.update({ where: { id: grantId }, data: { revokedAt: now } });
    return {
      result: { ok: true },
      audit: {
        action: "user.grant.revoke", resourceType: "User", resourceId: grant.userId, reason,
        diff: { grantId, effect: grant.effect },
      },
    };
  });
}

export function createInvitation(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { reason, ...input } = invitationInput.parse(body);
  return manage(session, ctx, "user.invitation.create", "user.manage", { ...input, reason }, async (tx, actor) => {
    const targets = await tx.user.findMany({ where: { email: sameText(input.email) }, select: { id: true, role: true } });
    for (const target of targets) {
      assertUserTarget(actor, target);
      assertOtherGrants(actor, target.id);
    }
    const scope = { scopeType: input.scopeType, scopeId: input.scopeId ?? null };
    assertDelegation(actor, scope, ROLES[input.roleKey].grants);
    const now = clock.now();
    const token = randomToken();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const pending = await tx.invitation.findMany({
      where: { email: sameText(input.email), acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    const revokedIds = pending.map(({ id }) => id);
    await tx.invitation.updateMany({ where: { id: { in: revokedIds } }, data: { revokedAt: now } });
    const { id } = await tx.invitation.create({
      data: { ...input, ...scope, tokenHash: sha256(token), invitedById: actor.id, createdAt: now, expiresAt },
      select: { id: true },
    });
    return {
      result: { id, token, expiresAt },
      audit: {
        action: "user.invitation.create", resourceType: "Invitation", resourceId: id, reason,
        diff: { roleKey: input.roleKey, ...scope, revokedIds },
      },
    };
  }, { once: true });
}

export function revokeInvitation(session: SessionInfo, id: number, ctx: CommandContext) {
  return manage(session, ctx, "user.invitation.revoke", "user.manage", { id }, async (tx, actor) => {
    const invitation = await tx.invitation.findUnique({ where: { id } });
    const now = clock.now();
    if (!invitation || invitationStatus(invitation, now) !== "PENDING") throw new ApiError("NOT_FOUND");
    const targets = await tx.user.findMany({
      where: { email: sameText(invitation.email) }, select: { id: true, role: true },
    });
    targets.forEach((target) => assertUserTarget(actor, target));
    await tx.invitation.update({ where: { id }, data: { revokedAt: now } });
    return {
      result: { ok: true },
      audit: { action: "user.invitation.revoke", resourceType: "Invitation", resourceId: id },
    };
  });
}

export function resetMfa(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext) {
  return endSessions(session, userId, body, ctx, true);
}

export function revokeUserSessions(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext) {
  return endSessions(session, userId, body, ctx, false);
}

function endSessions(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext, reset: boolean) {
  const { reason } = reasonInput.parse(body);
  const action = reset ? "user.mfa.reset" : "user.sessions.revoke";
  return manage(session, ctx, action, "user.manage", { userId, reason }, async (tx, actor) => {
    const target = await targetUser(tx, actor, { id: userId });
    if (reset) {
      if (target.id === actor.id) {
        throw new ApiError("FORBIDDEN", "You cannot reset your own second factor here", "आप यहाँ अपना दो-चरणीय सत्यापन नहीं हटा सकते");
      }
      await tx.totpCredential.deleteMany({ where: { userId } });
      await tx.recoveryCode.deleteMany({ where: { userId } });
    }
    const { count } = await revokeSessions(tx, userId);
    return {
      result: { ok: true },
      audit: { action, resourceType: "User", resourceId: userId, reason, diff: { sessionsRevoked: count } },
    };
  }, { recent: reset || userId !== session.user.id });
}
