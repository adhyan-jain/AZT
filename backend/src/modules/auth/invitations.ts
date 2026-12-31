import { clock } from "@/lib/clock";
import { CommandContext, runCommand, Tx } from "@/lib/command";
import { sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { sameText } from "@/lib/sameText";
import { can, GRANTABLE_ROLES, lockAdminSet, ROLES, type GrantableRole, type UserActor } from "@/policy";
import { z } from "zod";
import { canDelegate } from "@/modules/users/access";
import { invitationStatus } from "@/modules/users/queries";
import prisma from "@/utils/prisma";
import { acceptInput, invitationToken, invitedPassword } from "./schemas";
import { createSession, lockUser, reloadSession, revokeSessions, SessionInfo, signInResult } from "./session";
import { assertActive, hashPassword, invalidCredentials, matchesPassword } from "./password";

async function pendingInvitation(db: Tx, token: string) {
  if (!invitationToken.safeParse(token).success) throw new ApiError("NOT_FOUND");
  const row = await db.invitation.findUnique({ where: { tokenHash: sha256(token) } });
  const roleKey = row?.roleKey as GrantableRole | undefined;
  if (!row || !roleKey || !GRANTABLE_ROLES.includes(roleKey) || invitationStatus(row, clock.now()) !== "PENDING") {
    throw new ApiError("NOT_FOUND");
  }
  return { ...row, roleKey };
}

const byEmail = (email: string) => ({ email: sameText(email) });

export async function invitationDetails(value: unknown) {
  if (typeof value !== "string") throw new ApiError("NOT_FOUND");
  const { email, roleKey, expiresAt } = await pendingInvitation(prisma, value);
  const hasAccount = !!(await prisma.user.findFirst({ where: byEmail(email), select: { id: true } }));
  return { email, roleLabelHi: ROLES[roleKey].labelHi, expiresAt, hasAccount };
}

export function acceptInvitation(body: unknown, ctx: CommandContext, userAgent?: string, session?: SessionInfo) {
  const { token, name, password } = acceptInput.parse(body);
  return runCommand({ name: "auth.invitation.accept", actorId: null, input: {}, ctx }, async (tx) => {
    await lockAdminSet(tx);
    const invitation = await pendingInvitation(tx, token);
    const inviter = await tx.user.findUnique({ where: { id: invitation.invitedById }, include: { grants: true } });
    if (!inviter) throw new ApiError("NOT_FOUND");
    const authority: UserActor = { type: "user", ...inviter, mfaPending: false };
    if (!can(authority, "user.manage").allowed || !can(authority, "role.manage").allowed
      || !canDelegate(authority, invitation, ROLES[invitation.roleKey].grants)) {
      throw new ApiError("NOT_FOUND");
    }

    const accounts = await tx.user.findMany({ where: byEmail(invitation.email), select: { id: true }, take: 2 });
    if (accounts.length > 1) throw new ApiError("NOT_FOUND");
    const [account] = accounts;
    let userId: number;
    if (!account) {
      const newAccount = z.object({ password: invitedPassword }).parse({ password });
      const passwordHash = await hashPassword(newAccount.password);
      const user = await tx.user.create({
        data: { email: invitation.email, name: name || null, passwordHash, role: "VIEWER", status: "ACTIVE" },
      });
      userId = user.id;
    } else {
      await lockUser(tx, account.id);
      const user = await tx.user.findUniqueOrThrow({ where: { id: account.id } });
      if (authority.role !== "ADMIN" && (user.role === "ADMIN" || user.id === authority.id)) {
        throw new ApiError("NOT_FOUND");
      }

      if (!user.passwordHash && user.googleId && session?.user.id === user.id) {
        const current = await reloadSession(tx, session);
        if (current.user.email.toLowerCase() !== invitation.email.toLowerCase()) throw invalidCredentials();
      } else if (!(await matchesPassword(password ?? "", user.passwordHash))) {
        throw invalidCredentials();
      }
      if (user.status === "INVITED") {
        await tx.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
        await revokeSessions(tx, user.id);
      } else {
        assertActive(user.status);
      }
      userId = user.id;
    }

    const now = clock.now();
    const consumed = await tx.invitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { acceptedAt: now },
    });
    if (consumed.count !== 1) throw new ApiError("NOT_FOUND");
    const reason = await tx.auditEvent.findFirst({
      where: { resourceType: "Invitation", resourceId: String(invitation.id), action: "user.invitation.create" },
      select: { reason: true },
    });
    const grant = await tx.roleGrant.create({
      data: {
        userId, roleKey: invitation.roleKey, scopeType: invitation.scopeType, scopeId: invitation.scopeId,
        grantedById: invitation.invitedById, reason: reason?.reason,
      },
      select: { id: true },
    });
    const created = await createSession(tx, userId, userAgent);
    return {
      result: await signInResult(tx, created.token),
      auditActorId: userId,
      audit: {
        action: "auth.invitation.accept", resourceType: "User", resourceId: userId,
        diff: { invitationId: invitation.id, grantId: grant.id, sessionId: created.session.id, roleKey: invitation.roleKey },
      },
    };
  });
}
