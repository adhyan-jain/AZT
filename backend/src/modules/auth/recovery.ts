import { z } from "zod";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext } from "@/lib/command";
import { randomToken, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { can, lockAdminSet } from "@/policy";
import { reasonInput } from "@/modules/users/schemas";
import { hashPassword } from "./password";
import { invitationToken, invitedPassword } from "./schemas";
import { assertRecentAuth, lockUser, reloadSession, revokeSessions, type SessionInfo } from "./session";

const ttl = 30 * 60_000;
const redeemInput = z.strictObject({ token: invitationToken, password: invitedPassword });
const missing = () => new ApiError("NOT_FOUND", "Recovery link not available", "यह लिंक अब काम नहीं करता।");

export function issueRecovery(session: SessionInfo, userId: number, body: unknown, ctx: CommandContext) {
  const { reason } = reasonInput.parse(body);
  return runCommand({
    name: "user.recovery.issue", actorId: session.user.id, input: { userId, reason }, ctx, once: true,
    authorize: async (tx) => {
      await lockAdminSet(tx);
      const actor = await authorizeStaff(tx, session, "user.manage");
      if (actor.role !== "ADMIN" || actor.id === userId) throw new ApiError("FORBIDDEN");
      assertRecentAuth(await reloadSession(tx, session));
      await lockUser(tx, userId);
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw missing();
      if (user.status !== "ACTIVE" || !user.passwordHash) {
        throw new ApiError("BLOCKED", undefined, "इस खाते के लिए पासवर्ड बदलने का लिंक नहीं बन सकता।");
      }
      return actor.id;
    },
  }, async (tx, issuerId) => {
    const token = randomToken();
    const expiresAt = new Date(+clock.now() + ttl);
    const values = { tokenHash: sha256(token), issuerId, expiresAt, usedAt: null };
    await tx.passwordReset.upsert({ where: { userId }, create: { userId, ...values }, update: values });
    return { result: { token, expiresAt }, audit: { action: "user.recovery.issue", resourceType: "User", resourceId: userId, reason } };
  });
}

export function redeemRecovery(body: unknown, ctx: CommandContext) {
  const { token, password } = redeemInput.parse(body);
  const tokenHash = sha256(token);
  return runCommand({ name: "auth.recovery", actorId: null, input: {}, ctx }, async (tx) => {
    await lockAdminSet(tx);
    const reset = await tx.passwordReset.findUnique({ where: { tokenHash } });
    if (!reset || reset.usedAt || reset.expiresAt <= clock.now()) throw missing();
    await lockUser(tx, reset.userId);
    const [issuer, user] = await Promise.all([
      tx.user.findUnique({ where: { id: reset.issuerId }, include: { grants: true } }),
      tx.user.findUnique({ where: { id: reset.userId } }),
    ]);
    if (!issuer || issuer.role !== "ADMIN" || !can({ ...issuer, type: "user", mfaPending: false }, "user.manage").allowed
      || user?.status !== "ACTIVE" || !user.passwordHash) throw missing();
    const passwordHash = await hashPassword(password);
    const now = clock.now();
    const used = await tx.passwordReset.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (!used.count) throw missing();
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await revokeSessions(tx, user.id);
    return { result: { ok: true }, auditActorId: user.id, audit: {
      action: "auth.recovery", resourceType: "User", resourceId: user.id,
    } };
  });
}
