import type { Request, Response } from "express";
import type { Tx } from "@/lib/command";
import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { randomToken, sha256 } from "@/lib/crypto";
import { grantedBy, isLive, ROLES, UserActor } from "@/policy";

export const SESSION_COOKIE = "azt_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionInfo {
  id: number;
  token: string;
  viaCookie: boolean;
  user: { id: number; email: string; name: string | null; role: "VIEWER" | "ADMIN" };
  mfa: { required: boolean; enrolled: boolean; verified: boolean };
  actor: UserActor;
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
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      userAgent: userAgent?.slice(0, 300),
    },
  });
  return { token, session };
}

/** Reads session, status, role and grants from the DB on every call. */
export async function loadSession(token: string, viaCookie = false): Promise<SessionInfo | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { grants: true, totp: true } } },
  });
  const now = clock.now();
  if (!session || session.revokedAt || session.expiresAt <= now) return null;
  const { user } = session;
  if (user.status !== "ACTIVE") return null;

  const reader: string[] = ROLES.viewer.grants.map((g) => g.permission);
  const privileged =
    user.role === "ADMIN" ||
    user.grants.some(
      (g) => g.effect === "ALLOW" && isLive(g, now) && grantedBy(g).some((p) => !reader.includes(p.permission)),
    );
  const enrolled = !!user.totp?.confirmedAt;
  const verified = !!session.mfaVerifiedAt;
  const required = enrolled || (privileged && mfaEnforced());

  return {
    id: session.id,
    token,
    viaCookie,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    mfa: { required, enrolled, verified },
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

export function readToken(req: Request): { token: string; viaCookie: boolean } | null {
  const header = req.header("authorization");
  if (header) {
    return header.startsWith("Bearer ") ? { token: header.slice("Bearer ".length), viaCookie: false } : null;
  }
  const token = req.cookies?.[SESSION_COOKIE];
  return typeof token === "string" && token ? { token, viaCookie: true } : null;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

export function revokeSessions(db: Tx, userId: number, exceptId?: number) {
  return db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    data: { revokedAt: clock.now() },
  });
}
