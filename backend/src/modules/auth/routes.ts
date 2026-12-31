import { Request, Response, Router } from "express";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { limitRequests } from "@/lib/rateLimit";
import { sessionAccess } from "@/policy";
import { acceptInvitation, invitationDetails } from "./invitations";
import { authenticate, optionalAuthenticate, requireMfa } from "@/middleware/auth";
import * as commands from "./commands";
import * as queries from "./queries";
import { clearSessionCookie, csrfToken, setSessionCookie } from "./session";
import { redeemRecovery } from "./recovery";
import { sha256 } from "@/lib/crypto";
import { idParam } from "./schemas";

const WINDOW_MS = 15 * 60 * 1000;

const attemptOptions = { windowMs: WINDOW_MS, skipSuccessfulRequests: true };

export function authRouter() {
  const router = Router();
  const perIp = limitRequests("auth-ip", 50, attemptOptions);
  const perAccount = limitRequests("auth-account", 10, {
    ...attemptOptions,
    keyGenerator: (req) =>
      (req.auth?.user.email ?? (typeof req.body?.email === "string" ? req.body.email : "")).trim().toLowerCase(),
  });
  const perUser = limitRequests("mfa-user", 10, {
    ...attemptOptions,
    keyGenerator: (req) => String(req.auth!.user.id),
  });
  const invitationLookup = limitRequests("invitation-lookup", 50, { windowMs: WINDOW_MS });
  const invitationAttempt = limitRequests("invitation-accept", 10, {
    ...attemptOptions,
    keyGenerator: (req) => typeof req.body?.token === "string" ? sha256(req.body.token) : "",
  });

  const signIn = (command: typeof commands.login, status = 200) =>
    asyncHandler(async (req: Request, res: Response) => {
      const result = await command(req.body, commandContext(req), req.header("user-agent"));
      setSessionCookie(res, result.token);
      res.status(status).json(result);
    });

  router.post("/register", perIp, signIn(commands.register, 201));
  router.post("/login", perIp, perAccount, signIn(commands.login));
  router.post("/google", perIp, signIn(commands.googleSignIn));
  router.get("/invitations/:token", invitationLookup, asyncHandler(async (req, res) =>
    res.json({ data: await invitationDetails(req.params.token) }),
  ));
  router.post("/invitations/accept", perIp, invitationAttempt, optionalAuthenticate, asyncHandler(async (req, res) => {
    const result = await acceptInvitation(req.body, commandContext(req), req.header("user-agent"), req.auth);
    setSessionCookie(res, result.token);
    res.json(result);
  }));

  router.post("/recovery", limitRequests("auth-recovery", 15, { windowMs: WINDOW_MS }), asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(await redeemRecovery(req.body, commandContext(req)));
  }));

  router.get("/me", authenticate, (req, res) => {
    const { user, mfa, token } = req.auth!;
    res.json({ data: user, mfa, csrfToken: csrfToken(token), access: sessionAccess(req.auth!.actor) });
  });

  router.post("/reauth", perIp, authenticate, perAccount, perUser, asyncHandler(async (req, res) =>
    res.json(await commands.reauthenticate(req.auth!, req.body, commandContext(req))),
  ));

  router.post(
    "/logout",
    authenticate,
    asyncHandler(async (req, res) => {
      await commands.logout(req.auth!, commandContext(req));
      clearSessionCookie(res);
      res.json({ ok: true });
    }),
  );

  router.post(
    "/mfa/enrol",
    authenticate,
    perUser,
    asyncHandler(async (req, res) => res.json({ data: await commands.enrolTotp(req.auth!, commandContext(req)) })),
  );
  router.post(
    "/mfa/confirm",
    authenticate,
    perUser,
    asyncHandler(async (req, res) => {
      res.json({ data: await commands.confirmTotp(req.auth!, req.body, commandContext(req)) });
    }),
  );
  router.post(
    "/mfa/verify",
    authenticate,
    perUser,
    asyncHandler(async (req, res) => {
      await commands.verifyMfa(req.auth!, req.body, commandContext(req));
      res.json({ ok: true });
    }),
  );

  router.get(
    "/sessions",
    authenticate,
    requireMfa,
    asyncHandler(async (req, res) => res.json({ data: await queries.listSessions(req.auth!) })),
  );
  router.delete(
    "/sessions/:id",
    authenticate,
    requireMfa,
    asyncHandler(async (req, res) => {
      await commands.revokeSession(req.auth!, idParam.parse(req.params.id), commandContext(req));
      res.json({ ok: true });
    }),
  );

  router.get("/permissions", authenticate, (req, res) => res.json({ data: queries.permissionsFor(req.auth!) }));

  return router;
}
