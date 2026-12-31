import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { runSiteJobs } from "@/modules/site/links";
import { admin, app, PASSWORD, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

it("issues a reset link only from an admin, keeps MFA, and accepts the link only once", async () => {
  const boss = await admin();
  const person = await signedIn();
  const manager = await signedIn();
  await prisma.roleGrant.create({ data: { userId: manager.user.id, permission: "user.manage", scopeType: "GLOBAL" } });
  const path = `/api/users/${person.user.id}/recovery`;
  const body = { reason: "पासवर्ड भूल गए" };
  expect((await app().post(path).set(manager.bearer).send(body)).status).toBe(403);
  const issued = await app().post(path).set(boss.bearer).set("Idempotency-Key", "issue-once").send(body);
  expect(issued.status).toBe(201);
  const { token } = issued.body.data;
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect((await app().post(path).set(boss.bearer).set("Idempotency-Key", "issue-once").send(body)).status).toBe(409);
  expect(JSON.stringify(await prisma.auditEvent.findMany({ where: { resourceId: String(person.user.id) } }))).not.toContain(token);

  const password = "new-invented-password";
  const attempts = await Promise.all([1, 2].map(() => app().post("/api/auth/recovery").send({ token, password })));
  expect(attempts.map((attempt) => attempt.status).sort()).toEqual([200, 404]);
  expect((await app().get("/api/auth/me").set(person.bearer)).status).toBe(401);
  expect((await app().post("/api/auth/login").send({ email: person.user.email, password: PASSWORD })).status).toBe(401);
  expect((await app().post("/api/auth/login").send({ email: person.user.email, password })).body.mfa).toMatchObject({ enrolled: true, verified: false });
});

it("invalidates replaced and expired recovery links", async () => {
  const boss = await admin();
  const person = await signedIn();
  const at = clock.now();
  const time = vi.spyOn(clock, "now").mockReturnValue(at);
  const issue = () => app().post(`/api/users/${person.user.id}/recovery`).set(boss.bearer).send({ reason: "पासवर्ड भूल गए" });
  const old = (await issue()).body.data;
  const current = (await issue()).body.data;
  const redeem = (token: string) => app().post("/api/auth/recovery").send({ token, password: "new-invented-password" });
  expect((await redeem(old.token)).status).toBe(404);
  time.mockReturnValue(new Date(current.expiresAt));
  expect((await redeem(current.token)).status).toBe(404);
});

it("reports expired leases and overdue schedules without returning job payloads", async () => {
  const boss = await admin();
  await prisma.job.createMany({ data: [
    { type: "article.release", dedupeKey: "late", runAfter: new Date("2020-01-01"), payload: { private: "hidden payload" } },
    { type: "import.assemble", dedupeKey: "stale", status: "RUNNING", leaseUntil: new Date("2020-01-01") },
    { type: "article.release", dedupeKey: "later", runAfter: new Date(+clock.now() + 60_000) },
  ] });
  const response = await app().get("/api/admin/operations").set(boss.bearer);
  expect(response.body.data.health).toMatchObject({ staleJobs: 1, overduePublications: 1 });
  expect(JSON.stringify(response.body)).not.toContain("hidden payload");
});

it("reports an overdue approved story revision with no queued release", async () => {
  const boss = await admin();
  const article = await prisma.article.create({ data: { title: "तय खबर", slug: "missed-story" } });
  const revision = await prisma.articleRevision.create({ data: {
    articleId: article.id, number: 1, state: "SCHEDULED", title: article.title, contentHash: "test",
    scheduledFor: new Date("2024-01-01"), scheduledById: boss.user.id,
  } });
  await prisma.article.update({ where: { id: article.id }, data: { workingRevisionId: revision.id } });
  const response = await app().get("/api/admin/operations").set(boss.bearer);
  expect(response.body.data.health.missedPublications).toBe(1);
});

it("cancels a queued link check when the requester loses site access", async () => {
  const editor = await signedIn();
  const grant = await prisma.roleGrant.create({ data: { userId: editor.user.id, permission: "site.manage" } });
  await app().post("/api/admin/site/links").set(editor.bearer).send({}).expect(202);
  await prisma.roleGrant.update({ where: { id: grant.id }, data: { revokedAt: clock.now() } });
  await runSiteJobs("revoked-link-check");
  expect(await prisma.siteLinkCheck.count()).toBe(0);
  expect(await prisma.job.findUnique({ where: { dedupeKey: "site.links" } })).toMatchObject({
    status: "CANCELLED", leaseUntil: null, lastError: expect.any(String),
  });
});

it("only grants credentialed browser access to an allowed origin", async () => {
  vi.stubEnv("CORS_ORIGIN", "https://azt.example.invalid");
  try {
    const preflight = (origin: string) => app().options("/api/auth/me").set({
      Origin: origin, "Access-Control-Request-Method": "GET",
    });
    const denied = await preflight("https://azt.example.invalid.example.invalid").expect(403);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    const allowed = await preflight("https://azt.example.invalid").expect(204);
    expect(allowed.headers).toMatchObject({
      "access-control-allow-origin": "https://azt.example.invalid", "access-control-allow-credentials": "true",
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
