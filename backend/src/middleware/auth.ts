import { timingSafeEqual } from "node:crypto";
import { Request, Response, NextFunction } from "express";
import { asyncHandler } from "@/lib/http";
import { ApiError } from "@/lib/errors";
import { csrfToken, loadSession, readToken, SessionInfo } from "@/modules/auth/session";
import { can, isStaff } from "@/policy";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: SessionInfo;
    }
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Browsers attach cookies by themselves, so cookie-authenticated writes must
// also prove they can read the token handed to our own frontend.
function assertCsrf(req: Request, session: SessionInfo) {
  if (!session.viaCookie || SAFE_METHODS.has(req.method)) return;
  const given = Buffer.from(req.header("x-csrf-token") ?? "");
  const expected = Buffer.from(csrfToken(session.token));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ApiError("FORBIDDEN", "Missing or invalid CSRF token", "सुरक्षा टोकन गायब या गलत है");
  }
}

async function resolve(req: Request): Promise<SessionInfo | null> {
  const found = readToken(req);
  return found ? loadSession(found.token, found.viaCookie) : null;
}

export const authenticate = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  if (!res.hasHeader("Cache-Control")) res.set("Cache-Control", "private, no-store");
  const session = await resolve(req);
  if (!session) throw new ApiError("UNAUTHENTICATED");
  assertCsrf(req, session);
  req.auth = session;
  next();
});

// Public routes may also accept a session. If used for writes, enforce CSRF.
export const optionalAuthenticate = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  req.auth = (await resolve(req)) ?? undefined;
  if (req.auth) assertCsrf(req, req.auth);
  next();
});

export function assertMfaSatisfied(session: SessionInfo) {
  if (!session.actor.mfaPending) return;
  throw new ApiError("FORBIDDEN", "Two-step verification required", "दो-चरणीय सत्यापन ज़रूरी है", {
    mfa: session.mfa.enrolled ? "verify" : "enrol",
  });
}

export function requireMfa(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) return next(new ApiError("UNAUTHENTICATED"));
  assertMfaSatisfied(req.auth);
  next();
}

export function requireStaff(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) return next(new ApiError("UNAUTHENTICATED"));
  assertMfaSatisfied(req.auth);
  if (!isStaff(req.auth.actor)) return next(new ApiError("FORBIDDEN"));
  next();
}

export const canSeeUnpublished = (req: Request) =>
  !!req.auth && can(req.auth.actor, "revision.view").allowed;
