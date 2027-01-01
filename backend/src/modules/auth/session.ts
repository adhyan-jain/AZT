import type { Request, Response } from "express";
import type { Tx } from "@/lib/command";
import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { randomToken, sha256 } from "@/lib/crypto";
import { isStaff, UserActor } from "@/policy";
import { ApiError } from "@/lib/errors";

export const SESSION_COOKIE = "azt_session";
export const PRODUCTION_SESSION_COOKIE = "__Host-azt_session";
const cookieName = () => process.env.NODE_ENV === "production" ? PRODUCTION_SESSION_COOKIE : SESSION_COOKIE;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STAFF_IDLE_MS = 12 * 60 * 60 * 1000;
const READER_IDLE_MS = 3 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;
const RECENT_AUTH_MS = 15 * 60 * 1000;

export interface SessionInfo {
  id: number;
  token: string;
  viaCookie: boolean;
  user: { id: number; email: string; name: string | null; role: "VIEWER" | "ADMIN" };
  mfa: { required: boolean; enrolled: boolean; verified: boolean };
  actor: UserActor;
  recentAuthAt: Date;
  reauthMethods: ("password" | "code")[];
}

export const csrfToken = (sessionToken: string) => sha256(`csrf:${sessionToken}`);

// Secure by default; MFA_REQUIRED=false only defers forced enrolment while a
// client has no enrolment screen. Enrolled users are always challenged.
const mfaEnforced = () => process.env.MFA_REQUIRED !== "false";

export async function createSession(db: Tx, userId: number, userAgent?: string) {
  const token = randomToken();
  const now = clock.now();
  const session = await db.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      createdAt: now,
      recentAuthAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      userAgent: userAgent?.slice(0, 300),
    },
  });
  return { token, session };
}

/** Reads session, status, role and grants from the DB on every call. */
export async function loadSession(token: string, viaCookie = false, db: Tx = prisma): Promise<SessionInfo | null> {
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { grants: true, totp: true } } },
  });
  const now = clock.now();
  if (!session || session.revokedAt || session.expiresAt <= now) return null;
  const { user } = session;
  if (user.status !== "ACTIVE") return null;

  const staff = isStaff(user, now);
  const idle = now.getTime() - session.lastUsedAt.getTime();
  if (idle >= (staff ? STAFF_IDLE_MS : READER_IDLE_MS)) return null;
  if (db === prisma && idle >= TOUCH_INTERVAL_MS) {
    await db.session.updateMany({
      where: { id: session.id, revokedAt: null, lastUsedAt: { lte: new Date(now.getTime() - TOUCH_INTERVAL_MS) } },
      data: { lastUsedAt: now },
    });
  }
  const enrolled = !!user.totp?.confirmedAt;
  const verified = !!session.mfaVerifiedAt;
  const required = enrolled || (staff && mfaEnforced());

  return {
    id: session.id,
    token,
    viaCookie,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    mfa: { required, enrolled, verified },
    recentAuthAt: session.recentAuthAt,
    reauthMethods: [...(user.passwordHash ? ["password" as const] : []), ...(enrolled ? ["code" as const] : [])],
    actor: {
      type: "user",
      id: user.id,
      role: user.role,
      status: user.status,
      grants: user.grants,
      mfaPending: required && !verified,
    },
  };
}

export async function reloadSession(tx: Tx, session: SessionInfo) {
  const current = await loadSession(session.token, session.viaCookie, tx);
  if (!current) throw new ApiError("UNAUTHENTICATED");
  return current;
}

export function assertRecentAuth(session: SessionInfo) {
  if (clock.now().getTime() - session.recentAuthAt.getTime() >= RECENT_AUTH_MS) {
    throw new ApiError("FORBIDDEN", "Sign in again to continue", "जारी रखने के लिए फिर से पुष्टि करें", {
      requires: "reauth",
      methods: session.reauthMethods,
    });
  }
}

export async function lockUser(tx: Tx, userId: number) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

export function readToken(req: Request): { token: string; viaCookie: boolean } | null {
  const header = req.header("authorization");
  if (header) {
    return header.startsWith("Bearer ") ? { token: header.slice("Bearer ".length), viaCookie: false } : null;
  }
  const token = req.cookies?.[cookieName()];
  return typeof token === "string" && token ? { token, viaCookie: true } : null;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

export function setSessionCookie(res: Response, token: string) {
  res.cookie(cookieName(), token, { ...cookieOptions(), maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(cookieName(), cookieOptions());
}

export function revokeSessions(db: Tx, userId: number, exceptId?: number) {
  return db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    data: { revokedAt: clock.now() },
  });
}

export async function signInResult(tx: Tx, token: string) {
  const session = await loadSession(token, false, tx);
  if (!session) throw new ApiError("UNAUTHENTICATED");
  return { token, user: session.user, csrfToken: csrfToken(token), mfa: session.mfa };
}
