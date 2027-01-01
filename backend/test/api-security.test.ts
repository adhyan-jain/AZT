import { fromWebServer } from "@/lib/rateLimit";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "@/app";
import { clock } from "@/lib/clock";
import { admin, app, PASSWORD, prisma, resetDb, signedIn } from "./helpers";

const NOW = clock.now;
beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  clock.now = NOW;
});

describe("API security and sessions", () => {
  it("uses Helmet and only opts into Vercel preview origins explicitly", async () => {
    const origin = "https://azt-abc-adhyan-jains-projects.vercel.app";
    vi.stubEnv("CORS_ORIGIN", "https://azt.example.invalid");
    vi.stubEnv("ALLOW_VERCEL_PREVIEWS", "false");
    const refused = await app().get("/health").set("Origin", origin);
    expect(refused.status).toBe(403);
    expect(refused.headers["access-control-allow-origin"]).toBeUndefined();
    expect(refused.headers["x-content-type-options"]).toBe("nosniff");
    expect(refused.headers["cross-origin-resource-policy"]).toBe("same-origin");
    expect(refused.headers["x-powered-by"]).toBeUndefined();

    vi.stubEnv("ALLOW_VERCEL_PREVIEWS", "true");
    const accepted = await app().get("/health").set("Origin", origin);
    expect(accepted.status).toBe(200);
    expect(accepted.headers["access-control-allow-origin"]).toBe(origin);
    expect((await app().get("/health").set("Origin", `${origin}.example.invalid`)).status).toBe(403);
  });

  it("sets a host-only production cookie, replaces its token on sign-in and disables private caching", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const reader = await signedIn();
    const login = () => app().post("/api/auth/login").send({ email: reader.user.email, password: PASSWORD });
    const first = await login();
    const second = await login();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.token).not.toBe(second.body.token);
    const cookie = first.headers["set-cookie"][0];
    expect(cookie).toMatch(/^__Host-azt_session=.*Path=\/.*HttpOnly.*Secure.*SameSite=Lax/);
    expect(cookie).not.toContain("Domain=");
    expect(first.headers["cache-control"]).toBe("private, no-store");
    const auth = await app().get("/api/auth/me").set("Cookie", `__Host-azt_session=${first.body.token}`);
    expect(auth.status).toBe(200);
    expect(auth.headers["cache-control"]).toBe("private, no-store");
    expect((await app().get("/api/auth/me").set("Cookie", `azt_session=${first.body.token}`)).status).toBe(401);
    expect((await app().get("/api/articles").set(reader.bearer)).headers["cache-control"]).toBe("private, no-store");
  });

  it("expires idle staff sessions after 12 hours and records activity at most every five minutes", async () => {
    const start = Date.now();
    clock.now = () => new Date(start);
    const [boss, reader, idle] = await Promise.all([admin(), signedIn(), admin()]);
    const me = (token: string) => app().get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const lastUsed = async () => (await prisma.session.findUniqueOrThrow({ where: { id: boss.sessionId } })).lastUsedAt;
    clock.now = () => new Date(start + 4 * 60_000);
    expect((await me(boss.token)).status).toBe(200);
    expect((await lastUsed()).getTime()).toBe(start);
    clock.now = () => new Date(start + 5 * 60_000);
    expect((await me(boss.token)).status).toBe(200);
    expect((await lastUsed()).getTime()).toBe(start + 5 * 60_000);
    clock.now = () => new Date(start + 12 * 60 * 60_000);
    expect((await me(idle.token)).status).toBe(401);
    expect((await me(boss.token)).status).toBe(200);
    expect((await me(reader.token)).status).toBe(200);
    // A reader was last seen at twelve hours: three days of silence ends the session.
    clock.now = () => new Date(start + 84 * 60 * 60_000);
    expect((await me(reader.token)).status).toBe(401);
  });
});

describe("shared rate limits", () => {
  it("recognises our own web server only by the full shared key", () => {
    const from = (key: string) => fromWebServer({ get: () => key });
    const key = "k".repeat(32);
    expect(from(key)).toBe(false);
    vi.stubEnv("WEB_SERVER_KEY", key);
    expect([from(key), from("x".repeat(32)), from("")]).toEqual([true, false, false]);
    vi.stubEnv("WEB_SERVER_KEY", "short");
    expect(from("short")).toBe(false);
    vi.unstubAllEnvs();
  });

  it("shares an account's failed login counter across app instances", async () => {
    const start = Date.now();
    clock.now = () => new Date(start);
    const apps = [request(createApp()), request(createApp())];
    const attempt = (n: number) => apps[n % 2].post("/api/auth/login").send({
      email: "shared@example.invalid", password: "wrong",
    });
    for (let n = 0; n < 10; n++) expect((await attempt(n)).status).toBe(401);
    expect((await attempt(10)).status).toBe(429);
  });

  it.each([
    ["search", "/api/search?q=news", 600],
    ["writes", "/api/categories", 600],
  ] as const)("enforces the %s limit on %s at %i requests", async (bucket, url, limit) => {
    const start = Date.now();
    clock.now = () => new Date(start);
    const read = (agent: ReturnType<typeof request>) => bucket === "writes" ? agent.post(url) : agent.get(url);
    const first = await read(app());
    expect(first.status).toBe(bucket === "writes" ? 401 : 200);
    const where = { key: { contains: `:${bucket}:` } };
    expect((await prisma.rateLimitCounter.updateMany({ where, data: { hits: limit - 1 } })).count).toBe(1);
    expect((await read(app())).status).toBe(first.status);
    expect((await read(app())).status).toBe(429);
    clock.now = () => new Date(start + 60_000);
    expect((await read(app())).status).toBe(first.status);
  });

  it("fails closed for login and MFA and leaves search available if rate storage fails", async () => {
    const boss = await admin();
    const query = prisma.$queryRaw.bind(prisma);
    vi.spyOn(prisma, "$queryRaw").mockImplementation((sql, ...values) => {
      if (String(sql).includes('INSERT INTO "RateLimitCounter"') &&
        /:(?:auth-ip|mfa-user|search):/.test(String(values[0]))) throw new Error("rate store failure");
      return query(sql, ...values);
    });
    const login = await app().post("/api/auth/login").send({ email: boss.user.email, password: PASSWORD });
    expect(login.status).toBe(500);
    const verify = await app().post("/api/auth/mfa/verify").set(boss.bearer).send({ code: "000000" });
    expect(verify.status).toBe(500);
    expect((await app().get("/api/search?q=news")).status).toBe(200);
  });
});
