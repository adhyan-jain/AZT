import { Request, Response, Router } from "express";
import { rateLimit, Options } from "express-rate-limit";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { authenticate, requireMfa } from "@/middleware/auth";
import * as commands from "./commands";
import * as queries from "./queries";
import { clearSessionCookie, csrfToken, setSessionCookie } from "./session";
import { codeInput, idParam } from "./schemas";

const WINDOW_MS = 15 * 60 * 1000;

// Counts failed attempts only. In-memory: per process, reset on restart.
const limiter = (limit: number, keyGenerator?: Options["keyGenerator"]) =>
  rateLimit({
    windowMs: WINDOW_MS,
    limit,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator, validate: { keyGeneratorIpFallback: false } } : {}),
    handler: (req, res, next) => next(new ApiError("RATE_LIMITED")),
  });

// A factory so that each app instance has its own counters.
export function authRouter() {
  const router = Router();
  const perIp = limiter(50);
  const perAccount = limiter(10, (req) => String(req.body?.email ?? "").trim().toLowerCase());
  const perUser = limiter(10, (req) => `user:${req.auth!.user.id}`);

  const signIn = (command: typeof commands.login, status = 200) =>
    asyncHandler(async (req: Request, res: Response) => {
      const result = await command(req.body, commandContext(req), req.header("user-agent"));
      setSessionCookie(res, result.token);
      res.status(status).json(result);
    });

  router.post("/register", perIp, signIn(commands.register, 201));
  router.post("/login", perIp, perAccount, signIn(commands.login));
  router.post("/google", perIp, signIn(commands.googleSignIn));

  router.get("/me", authenticate, (req, res) => {
    const { user, mfa, token } = req.auth!;
    res.json({ data: user, mfa, csrfToken: csrfToken(token) });
  });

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
    asyncHandler(async (req, res) => res.json({ data: await commands.enrolTotp(req.auth!) })),
  );
  router.post(
    "/mfa/confirm",
    authenticate,
    perUser,
    asyncHandler(async (req, res) => {
      const { code } = codeInput.parse(req.body);
      res.json({ data: await commands.confirmTotp(req.auth!, code, commandContext(req)) });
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
