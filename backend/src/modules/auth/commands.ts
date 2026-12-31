import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import * as OTPAuth from "otpauth";
import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { CommandContext, runCommand, Tx, writeAudit } from "@/lib/command";
import { decrypt, encrypt, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import { createSession, lockUser, reloadSession, revokeSessions, SessionInfo, signInResult } from "./session";
import { isLive } from "@/policy";
import { assertActive, hashPassword, invalidCredentials, matchesPassword } from "./password";
import { codeInput, googleInput, loginInput, reauthInput, registerInput, verifyInput } from "./schemas";

const RECOVERY_CODE_COUNT = 10;
const DEMO_PASSWORDS = ["admin123", "local-only-admin-1"];
const googleClient = new OAuth2Client();

async function openSession(tx: Tx, userId: number, userAgent?: string) {
  const { token, session } = await createSession(tx, userId, userAgent);
  return {
    result: await signInResult(tx, token),
    auditActorId: userId,
    audit: { action: "auth.login", resourceType: "Session", resourceId: session.id },
  };
}

export async function register(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { email, password, name } = registerInput.parse(body);
  const passwordHash = await hashPassword(password);
  return runCommand({ name: "auth.register", actorId: null, input: {}, ctx }, async (tx) => {
    if (await tx.user.findUnique({ where: { email } })) {
      throw new ApiError("CONFLICT", "An account with that email already exists", "इस ईमेल से खाता पहले से है");
    }
    const user = await tx.user.create({ data: { email, name: name || null, passwordHash, role: "VIEWER" } });
    return openSession(tx, user.id, userAgent);
  });
}

export async function login(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { email, password } = loginInput.parse(body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!(await matchesPassword(password, user?.passwordHash)) || !user) throw invalidCredentials();
  // Demo passwords are printed in this repository, so they never open a real site.
  if (process.env.NODE_ENV === "production" && DEMO_PASSWORDS.includes(password)) throw invalidCredentials();
  return runCommand({ name: "auth.login", actorId: null, input: {}, ctx }, async (tx) => {
    await lockUser(tx, user.id);
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (!current || current.passwordHash !== user.passwordHash) throw invalidCredentials();
    assertActive(current.status);
    return openSession(tx, user.id, userAgent);
  });
}

async function linkGoogle(tx: Tx, userId: number, googleId: string, ctx: CommandContext) {
  const current = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { grants: true } });
  assertActive(current.status);
  if (current.googleId === googleId) return current;
  if (current.googleId) {
    throw new ApiError(
      "CONFLICT",
      "This email is linked to a different Google account",
      "यह ईमेल किसी दूसरे Google खाते से जुड़ा है",
    );
  }
  const now = clock.now();
  if (current.role === "ADMIN" || current.grants.some((grant) => grant.effect === "ALLOW" && isLive(grant, now))) {
    throw new ApiError(
      "CONFLICT",
      "This staff account cannot be linked to Google automatically. Sign in with your password.",
      "यह स्टाफ़ खाता Google से अपने-आप नहीं जुड़ सकता। पासवर्ड से साइन इन करें।",
    );
  }
  // An unverified address could have been used by someone else.
  const reset = !current.emailVerifiedAt;
  if (reset) {
    await revokeSessions(tx, userId);
    await tx.totpCredential.deleteMany({ where: { userId } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
  }
  const user = await tx.user.update({
    where: { id: userId },
    data: { googleId, emailVerifiedAt: current.emailVerifiedAt ?? now, ...(reset ? { passwordHash: null } : {}) },
  });
  await writeAudit(tx, userId, ctx.correlationId, {
    action: "auth.google.link",
    resourceType: "User",
    resourceId: userId,
    diff: { passwordCleared: reset && !!current.passwordHash },
  });
  return user;
}

export async function googleSignIn(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { idToken } = googleInput.parse(body);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new ApiError("INTERNAL");

  const payload = await googleClient
    .verifyIdToken({ idToken, audience: clientId })
    .then((ticket) => ticket.getPayload())
    .catch(() => undefined);
  const email = payload?.email;
  if (!email) throw new ApiError("UNAUTHENTICATED", "Invalid Google token", "Google साइन इन विफल रहा");

  return runCommand({ name: "auth.google", actorId: null, input: {}, ctx }, async (tx) => {
    const byGoogle = await tx.user.findUnique({ where: { googleId: payload.sub } });
    if (byGoogle) {
      await lockUser(tx, byGoogle.id);
      const current = await tx.user.findUniqueOrThrow({ where: { id: byGoogle.id } });
      assertActive(current.status);
      return openSession(tx, current.id, userAgent);
    }
    if (payload.email_verified !== true) {
      throw new ApiError("UNAUTHENTICATED", "Google email is not verified", "Google ईमेल सत्यापित नहीं है");
    }
    const byEmail = await tx.user.findUnique({ where: { email } });
    if (byEmail) await lockUser(tx, byEmail.id);
    const user = byEmail
      ? await linkGoogle(tx, byEmail.id, payload.sub, ctx)
      : await tx.user.create({
          data: { email, name: payload.name || null, googleId: payload.sub, role: "VIEWER", emailVerifiedAt: clock.now() },
        });
    return openSession(tx, user.id, userAgent);
  });
}

function sessionCommand<T>(
  name: string, session: SessionInfo, ctx: CommandContext,
  work: (tx: Tx, current: SessionInfo) => Promise<{
    result: T;
    audit: Parameters<typeof writeAudit>[3];
  }>,
) {
  return runCommand({
    name, actorId: session.user.id, input: {}, ctx: { correlationId: ctx.correlationId },
    authorize: async (tx) => {
      await lockUser(tx, session.user.id);
      return reloadSession(tx, session);
    },
  }, work);
}

export async function logout(session: SessionInfo, ctx: CommandContext) {
  await revokeSession(session, session.id, ctx);
}

export function revokeSession(session: SessionInfo, sessionId: number, ctx: CommandContext) {
  return sessionCommand("auth.session.revoke", session, ctx, async (tx, current) => {
    const { count } = await tx.session.updateMany({
      where: { id: sessionId, userId: current.user.id, revokedAt: null },
      data: { revokedAt: clock.now() },
    });
    if (count === 0) throw new ApiError("NOT_FOUND");
    return { result: { ok: true }, audit: { action: "auth.session.revoke", resourceType: "Session", resourceId: sessionId } };
  });
}

const totpFor = (secret: string, email: string) =>
  new OTPAuth.TOTP({ issuer: "AZT", label: email, secret: OTPAuth.Secret.fromBase32(secret) });

const enrolledError = () =>
  new ApiError("CONFLICT", "Two-step verification is already set up", "दो-चरणीय सत्यापन पहले से चालू है");

export function enrolTotp(session: SessionInfo, ctx: CommandContext) {
  return sessionCommand("auth.mfa.start", session, ctx, async (tx, current) => {
    const { id: userId, email } = current.user;
    if (current.mfa.enrolled) throw enrolledError();
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    const secretEnc = encrypt(secret);
    await tx.totpCredential.upsert({
      where: { userId },
      create: { userId, secretEnc },
      update: { secretEnc, confirmedAt: null, lastUsedStep: null },
    });
    return {
      result: { secret, otpauthUrl: totpFor(secret, email).toString() },
      audit: { action: "auth.mfa.start", resourceType: "User", resourceId: userId },
    };
  });
}

// Accepts one time step either side, and each step only once across sessions.
async function consumeTotp(tx: Tx, userId: number, email: string, code: string) {
  const credential = await tx.totpCredential.findUnique({ where: { userId } });
  if (!credential) return false;
  const totp = totpFor(decrypt(credential.secretEnc), email);
  const timestamp = clock.now().getTime();
  const delta = totp.validate({ token: code, timestamp, window: 1 });
  if (delta === null) return false;
  const step = Math.floor(timestamp / 1000 / totp.period) + delta;
  const { count } = await tx.totpCredential.updateMany({
    where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
    data: { lastUsedStep: step },
  });
  return count === 1;
}

const wrongCode = () => new ApiError("UNAUTHENTICATED", "That code is not valid", "यह कोड सही नहीं है");
const normaliseRecovery = (code: string) => code.replace(/[\s-]/g, "").toLowerCase();

function markVerified(tx: Tx, sessionId: number) {
  const now = clock.now();
  return tx.session.update({ where: { id: sessionId }, data: { mfaVerifiedAt: now, recentAuthAt: now } });
}

export function confirmTotp(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { code } = codeInput.parse(body);
  return sessionCommand("auth.mfa.enrol", session, ctx, async (tx, current) => {
    const { id: userId, email } = current.user;
    if (current.mfa.enrolled) throw enrolledError();
    if (!(await consumeTotp(tx, userId, email, code))) throw wrongCode();
    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      randomBytes(10).toString("hex").match(/.{5}/g)!.join("-"),
    );
    await tx.totpCredential.update({ where: { userId }, data: { confirmedAt: clock.now() } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.map((c) => ({ userId, codeHash: sha256(normaliseRecovery(c)) })),
    });
    await markVerified(tx, current.id);
    await revokeSessions(tx, userId, current.id);
    return {
      result: { recoveryCodes },
      audit: { action: "auth.mfa.enrol", resourceType: "User", resourceId: userId },
    };
  });
}

export function verifyMfa(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = verifyInput.parse(body);
  return sessionCommand("auth.mfa.verify", session, ctx, async (tx, current) => {
    const { id: userId, email } = current.user;
    if (!current.mfa.enrolled) {
      throw new ApiError("CONFLICT", "Two-step verification is not set up", "दो-चरणीय सत्यापन चालू नहीं है");
    }
    let method = "totp";
    if ("code" in input) {
      if (!(await consumeTotp(tx, userId, email, input.code))) throw wrongCode();
    } else {
      method = "recovery";
      const { count } = await tx.recoveryCode.updateMany({
        where: { userId, usedAt: null, codeHash: sha256(normaliseRecovery(input.recoveryCode)) },
        data: { usedAt: clock.now() },
      });
      if (count !== 1) throw wrongCode();
    }
    await markVerified(tx, current.id);
    return {
      result: { ok: true },
      audit: { action: "auth.mfa.verify", resourceType: "Session", resourceId: current.id, diff: { method } },
    };
  });
}

export function reauthenticate(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = reauthInput.parse(body);
  return sessionCommand("auth.reauth", session, ctx, async (tx, current) => {
    const { id: userId, email } = current.user;
    const method = "password" in input ? "password" : "code";
    if ("password" in input) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
      if (!(await matchesPassword(input.password, user.passwordHash))) throw invalidCredentials();
    } else if (!current.mfa.enrolled || !(await consumeTotp(tx, userId, email, input.code))) {
      throw wrongCode();
    }
    await tx.session.update({ where: { id: current.id }, data: { recentAuthAt: clock.now() } });
    return {
      result: { ok: true },
      audit: { action: "auth.reauth", resourceType: "Session", resourceId: current.id, diff: { method } },
    };
  });
}
