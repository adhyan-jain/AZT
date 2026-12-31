import { hashPassword } from "@/modules/auth/password";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { SESSION_TTL_MS } from "@/modules/auth/session";
import { admin, app, makeUser, PASSWORD, prisma, resetDb, signedIn, totpCode } from "./helpers";
import { createApp } from "@/app";
import request from "supertest";

const realNow = clock.now;
beforeEach(resetDb);
afterEach(() => {
  clock.now = realNow;
  delete process.env.MFA_REQUIRED;
});

const login = (email: string, password = PASSWORD) => app().post("/api/auth/login").send({ email, password });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const me = (token: string) => app().get("/api/auth/me").set(bearer(token));

describe("sessions", () => {
  it("never accepts a published demo password in production", async () => {
    const boss = await makeUser({ role: "ADMIN" });
    await prisma.user.update({ where: { id: boss.id }, data: { passwordHash: await hashPassword("admin123") } });
    const login = () => request(createApp()).post("/api/auth/login").send({ email: boss.email, password: "admin123" });
    expect((await login()).status).toBe(200);
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect((await login()).status).toBe(401);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("register and login keep the old response shape and set a hardened cookie", async () => {
    const registered = await app()
      .post("/api/auth/register")
      .send({ email: "new@example.invalid", password: PASSWORD, name: "पाठक" });
    expect(registered.status).toBe(201);
    expect(registered.body.user).toEqual({ id: expect.any(Number), email: "new@example.invalid", name: "पाठक", role: "VIEWER" });
    const res = await login("new@example.invalid");
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.headers["set-cookie"][0]).toMatch(/^azt_session=.*HttpOnly.*SameSite=Lax/);
    expect((await me(res.body.token)).body.data.email).toBe("new@example.invalid");
    // Only the hash of the token is stored.
    expect(await prisma.session.count({ where: { tokenHash: res.body.token } })).toBe(0);
  });

  it("rejects a wrong password and an unknown email alike", async () => {
    const user = await makeUser();
    const wrong = await login(user.email, "nope-nope");
    const unknown = await login("nobody@example.invalid");
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("needs a CSRF token for cookie-authenticated writes", async () => {
    const boss = await admin();
    const cookie = `azt_session=${boss.token}`;
    const create = (name: string, headers: Record<string, string> = {}) =>
      app().post("/api/categories").set("Cookie", cookie).set(headers).send({ name });
    const { body } = await app().get("/api/auth/me").set("Cookie", cookie);

    expect((await create("no-token")).status).toBe(403);
    expect((await create("bad-token", { "X-CSRF-Token": "0".repeat(64) })).status).toBe(403);
    expect((await app().post("/api/auth/logout").set("Cookie", cookie)).status).toBe(403);
    expect(await prisma.category.count()).toBe(0);
    expect((await create("good", { "X-CSRF-Token": body.csrfToken })).status).toBe(201);
  });

  it("logout revokes the session", async () => {
    const reader = await signedIn();
    expect((await app().post("/api/auth/logout").set(reader.bearer)).status).toBe(200);
    expect((await me(reader.token)).status).toBe(401);
  });

  it("lists and revokes only the user's own sessions", async () => {
    const one = await signedIn();
    const other = await signedIn();
    const list = await app().get("/api/auth/sessions").set(one.bearer);
    expect(list.body.data).toEqual([expect.objectContaining({ id: one.sessionId, current: true })]);
    expect((await app().delete(`/api/auth/sessions/${other.sessionId}`).set(one.bearer)).status).toBe(404);
    expect((await me(other.token)).status).toBe(200);
    expect((await app().delete(`/api/auth/sessions/${one.sessionId}`).set(one.bearer)).status).toBe(200);
    expect((await me(one.token)).status).toBe(401);
  });

  it("refuses an expired session", async () => {
    const boss = await admin();
    clock.now = () => new Date(Date.now() + SESSION_TTL_MS + 1000);
    expect((await me(boss.token)).status).toBe(401);
    expect((await app().post("/api/categories").set(boss.bearer).send({ name: "x" })).status).toBe(401);
  });

  it.each(["SUSPENDED", "DEACTIVATED", "INVITED"] as const)("refuses a %s user", async (status) => {
    const boss = await admin();
    await prisma.user.update({ where: { id: boss.user.id }, data: { status } });
    expect((await me(boss.token)).status).toBe(401);
    expect((await login(boss.user.email)).status).toBe(403);
  });

  it("rate limits repeated failed logins for an account", async () => {
    const server = createApp();
    const attempt = () =>
      request(server).post("/api/auth/login").send({ email: "target@example.invalid", password: "wrong-one" });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
  });
});

describe("two-step verification", () => {
  it("forces an existing admin to enrol at next login, without locking them out", async () => {
    const legacy = await makeUser({ role: "ADMIN" });
    const first = await login(legacy.email);
    expect(first.status).toBe(200);
    expect(first.body.mfa).toEqual({ required: true, enrolled: false, verified: false });
    const auth = bearer(first.body.token);

    const blocked = await app().post("/api/categories").set(auth).send({ name: "x" });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.details).toEqual({ mfa: "enrol" });
    expect((await app().get("/api/users").set(auth)).status).toBe(403);
    const second = await login(legacy.email);

    const { body } = await app().post("/api/auth/mfa/enrol").set(auth);
    const { secret } = body.data;
    const stored = await prisma.totpCredential.findUniqueOrThrow({ where: { userId: legacy.id } });
    expect(stored.secretEnc).not.toContain(secret);
    expect((await app().post("/api/auth/mfa/confirm").set(auth).send({ code: "000000" })).status).toBe(401);
    const confirmed = await app().post("/api/auth/mfa/confirm").set(auth).send({ code: totpCode(secret) });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.recoveryCodes).toHaveLength(10);
    const hashes = (await prisma.recoveryCode.findMany()).map((r) => r.codeHash);
    expect(hashes).not.toContain(confirmed.body.data.recoveryCodes[0]);

    expect((await app().post("/api/categories").set(auth).send({ name: "x" })).status).toBe(201);
    // The other password-only session is gone, and enrolment cannot be redone.
    expect((await me(second.body.token)).status).toBe(401);
    expect((await app().post("/api/auth/mfa/enrol").set(auth)).status).toBe(409);
  });

  it("challenges an enrolled user; a code and a recovery code each work once", async () => {
    const boss = await makeUser({ role: "ADMIN", mfa: true });
    const recoveryCode = "aaaaa-bbbbb-ccccc-ddddd";
    const { sha256 } = await import("@/lib/crypto");
    await prisma.recoveryCode.create({ data: { userId: boss.id, codeHash: sha256(recoveryCode.replace(/-/g, "")) } });

    const session = async () => bearer((await login(boss.email)).body.token);
    const verify = (auth: { Authorization: string }, body: object) => app().post("/api/auth/mfa/verify").set(auth).send(body);

    const a = await session();
    expect((await app().get("/api/users").set(a)).body.error.details).toEqual({ mfa: "verify" });
    expect((await app().post("/api/auth/mfa/enrol").set(a)).status).toBe(409);
    const code = totpCode(boss.secret);
    expect((await verify(a, { code })).status).toBe(200);
    expect((await app().get("/api/users").set(a)).status).toBe(200);

    const b = await session();
    expect((await verify(b, { code })).status).toBe(401); // replay
    expect((await verify(b, { recoveryCode })).status).toBe(200);
    expect((await verify(await session(), { recoveryCode })).status).toBe(401);
  });

  it("is required for a user holding a privileged grant, not for a reader", async () => {
    const reader = await makeUser();
    expect((await login(reader.email)).body.mfa.required).toBe(false);
    await prisma.roleGrant.create({ data: { userId: reader.id, roleKey: "publisher" } });
    expect((await login(reader.email)).body.mfa.required).toBe(true);
  });

  it("MFA_REQUIRED=false defers enrolment but still challenges enrolled users", async () => {
    process.env.MFA_REQUIRED = "false";
    const fresh = await makeUser({ role: "ADMIN" });
    const enrolled = await makeUser({ role: "ADMIN", mfa: true });
    const create = async (email: string, name: string) =>
      app().post("/api/categories").set(bearer((await login(email)).body.token)).send({ name });
    expect((await create(fresh.email, "one")).status).toBe(201);
    expect((await create(enrolled.email, "two")).status).toBe(403);
  });
});
