import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { OAuth2Client } from "google-auth-library";
import * as OTPAuth from "otpauth";
import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { CommandContext, Tx, writeAudit } from "@/lib/command";
import { decrypt, encrypt, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/errors";
import type { User } from "@/generated/prisma/client";
import { createSession, csrfToken, loadSession, revokeSessions, SessionInfo } from "./session";
import { googleInput, loginInput, registerInput, verifyInput } from "./schemas";

const SALT_ROUNDS = 10;
const RECOVERY_CODE_COUNT = 10;

const googleClient = new OAuth2Client();

const invalidCredentials = () =>
  new ApiError("UNAUTHENTICATED", "Invalid email or password", "ईमेल या पासवर्ड गलत है");

async function signIn(user: User, ctx: CommandContext, userAgent?: string) {
  if (user.status !== "ACTIVE") {
    throw new ApiError("FORBIDDEN", "This account is not active", "यह खाता सक्रिय नहीं है");
  }
  const { token } = await prisma.$transaction(async (tx) => {
    const created = await createSession(tx, user.id, userAgent);
    await writeAudit(tx, user.id, ctx.correlationId, {
      action: "auth.login",
      resourceType: "Session",
      resourceId: created.session.id,
    });
    return created;
  });
  const session = (await loadSession(token))!;
  return { token, user: session.user, csrfToken: csrfToken(token), mfa: session.mfa };
}

export async function register(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { email, password, name } = registerInput.parse(body);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ApiError("CONFLICT", "An account with that email already exists", "इस ईमेल से खाता पहले से है");
  }
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await prisma.user.create({
    data: { email, name: name || null, passwordHash, role: "VIEWER" },
  });
  return signIn(user, ctx, userAgent);
}

export async function login(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { email, password } = loginInput.parse(body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw invalidCredentials();
  }
  return signIn(user, ctx, userAgent);
}

export async function googleSignIn(body: unknown, ctx: CommandContext, userAgent?: string) {
  const { idToken } = googleInput.parse(body);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new ApiError("INTERNAL");

  const payload = await googleClient
    .verifyIdToken({ idToken, audience: clientId })
    .then((ticket) => ticket.getPayload())
    .catch(() => undefined);
  if (!payload?.email) {
    throw new ApiError("UNAUTHENTICATED", "Invalid Google token", "Google साइन इन विफल रहा");
  }

  let user = await prisma.user.findUnique({ where: { googleId: payload.sub } });
  if (!user) {
    // An unverified address proves nothing about who owns the account.
    if (payload.email_verified !== true) {
      throw new ApiError("UNAUTHENTICATED", "Google email is not verified", "Google ईमेल सत्यापित नहीं है");
    }
    const byEmail = await prisma.user.findUnique({ where: { email: payload.email } });
    if (byEmail?.googleId) {
      throw new ApiError("CONFLICT", "This email is linked to a different Google account");
    }
    user = byEmail
      ? await prisma.user.update({ where: { id: byEmail.id }, data: { googleId: payload.sub } })
      : await prisma.user.create({
          data: { email: payload.email, name: payload.name || null, googleId: payload.sub, role: "VIEWER" },
        });
  }
  return signIn(user, ctx, userAgent);
}

export async function logout(session: SessionInfo, ctx: CommandContext) {
  await revokeSession(session, session.id, ctx);
}

export async function revokeSession(session: SessionInfo, sessionId: number, ctx: CommandContext) {
  await prisma.$transaction(async (tx) => {
    // Scoped to the actor: nobody can revoke another user's session by id.
    const { count } = await tx.session.updateMany({
      where: { id: sessionId, userId: session.user.id, revokedAt: null },
      data: { revokedAt: clock.now() },
    });
    if (count === 0) throw new ApiError("NOT_FOUND");
    await writeAudit(tx, session.user.id, ctx.correlationId, {
      action: "auth.session.revoke",
      resourceType: "Session",
      resourceId: sessionId,
    });
  });
}

const totpFor = (secret: string, email: string) =>
  new OTPAuth.TOTP({ issuer: "AZT", label: email, secret: OTPAuth.Secret.fromBase32(secret) });

export async function enrolTotp(session: SessionInfo) {
  const { id: userId, email } = session.user;
  if (session.mfa.enrolled) {
    throw new ApiError("CONFLICT", "Two-step verification is already set up", "दो-चरणीय सत्यापन पहले से चालू है");
  }
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  const secretEnc = encrypt(secret);
  await prisma.totpCredential.upsert({
    where: { userId },
    create: { userId, secretEnc },
    update: { secretEnc, confirmedAt: null, lastUsedStep: null },
  });
  return { secret, otpauthUrl: totpFor(secret, email).toString() };
}

// Accepts one time step either side, and each step only once.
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

async function markVerified(tx: Tx, sessionId: number) {
  const now = clock.now();
  await tx.session.update({ where: { id: sessionId }, data: { mfaVerifiedAt: now, recentAuthAt: now } });
}

export async function confirmTotp(session: SessionInfo, code: string, ctx: CommandContext) {
  const { id: userId, email } = session.user;
  if (session.mfa.enrolled) throw new ApiError("CONFLICT", "Two-step verification is already set up");

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
    randomBytes(10).toString("hex").match(/.{5}/g)!.join("-"),
  );
  await prisma.$transaction(async (tx) => {
    if (!(await consumeTotp(tx, userId, email, code))) throw wrongCode();
    await tx.totpCredential.update({ where: { userId }, data: { confirmedAt: clock.now() } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.map((c) => ({ userId, codeHash: sha256(normaliseRecovery(c)) })),
    });
    await markVerified(tx, session.id);
    // Sessions opened with the password alone must not outlive enrolment.
    await revokeSessions(tx, userId, session.id);
    await writeAudit(tx, userId, ctx.correlationId, {
      action: "auth.mfa.enrol",
      resourceType: "User",
      resourceId: userId,
    });
  });
  return { recoveryCodes };
}

export async function verifyMfa(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const input = verifyInput.parse(body);
  const { id: userId, email } = session.user;
  if (!session.mfa.enrolled) throw new ApiError("CONFLICT", "Two-step verification is not set up");

  await prisma.$transaction(async (tx) => {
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
    await markVerified(tx, session.id);
    await writeAudit(tx, userId, ctx.correlationId, {
      action: "auth.mfa.verify",
      resourceType: "Session",
      resourceId: session.id,
      diff: { method },
    });
  });
}
