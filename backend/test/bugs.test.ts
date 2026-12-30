// One test per security bug found in the original code.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { OAuth2Client } from "google-auth-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { admin, app, makeUser, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

const article = (slug: string, extra: object = {}) =>
  prisma.article.create({ data: { title: "आज की खबर", slug, ...extra } });

describe("(a) edition detail and unpublished articles", () => {
  beforeEach(async () => {
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "ank-1" } });
    await article("live", { editionId: edition.id, isPublished: true });
    await article("draft", { editionId: edition.id });
  });
  const slugs = (res: any) => res.body.data.articles.map((a: any) => a.slug).sort();

  it("hides them from the public, even when asked", async () => {
    expect(slugs(await app().get("/api/editions/ank-1"))).toEqual(["live"]);
    expect(slugs(await app().get("/api/editions/ank-1?includeUnpublished=true"))).toEqual(["live"]);
    const viewer = await signedIn();
    expect(slugs(await app().get("/api/editions/ank-1?includeUnpublished=true").set(viewer.bearer))).toEqual(["live"]);
  });

  it("shows them to an admin who asks", async () => {
    const boss = await admin();
    const res = await app().get("/api/editions/ank-1?includeUnpublished=true").set(boss.bearer);
    expect(slugs(res)).toEqual(["draft", "live"]);
  });
});

describe("(b) article update accepts only known, valid fields", () => {
  it("refuses fields outside the whitelist and bad types", async () => {
    const boss = await admin();
    const row = await article("a1");
    for (const body of [{ id: 999999 }, { createdAt: "2000-01-01" }, { isPublished: "yes" }, { title: "" }]) {
      const res = await app().put(`/api/articles/${row.id}`).set(boss.bearer).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION");
    }
    expect(await prisma.article.findUnique({ where: { id: row.id } })).toEqual(row);
  });

  it("updates allowed fields, replaces tags and writes audit and outbox rows", async () => {
    const boss = await admin();
    const row = await article("a2");
    const [r1, r2] = await Promise.all(
      ["r1", "r2"].map((slug) => prisma.region.create({ data: { name: slug, slug } })),
    );
    const community = await prisma.community.create({ data: { name: "c", slug: "c" } });
    const category = await prisma.category.create({ data: { name: "k", slug: "k" } });
    await prisma.articleRegion.create({ data: { articleId: row.id, regionId: r1.id } });

    const res = await app()
      .put(`/api/articles/${row.id}`)
      .set(boss.bearer)
      .send({ isPublished: true, pdfPageNumber: "3", regionIds: [String(r2.id)], communityIds: [community.id], categoryIds: [category.id] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ isPublished: true, pdfPageNumber: 3 });
    expect((await prisma.articleRegion.findMany()).map((x) => x.regionId)).toEqual([r2.id]);
    expect(await prisma.articleCommunity.count()).toBe(1);
    expect(await prisma.articleCategory.count()).toBe(1);
    expect(await prisma.auditEvent.count({ where: { actorId: boss.user.id, action: "article.update" } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { type: "article.update" } })).toBe(1);
  });

  it("replays an idempotency key instead of writing twice", async () => {
    const boss = await admin();
    const row = await article("a3");
    const put = (title: string) =>
      app().put(`/api/articles/${row.id}`).set(boss.bearer).set("Idempotency-Key", "k1").send({ title });
    const [first, second] = await Promise.all([put("one"), put("one")]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await prisma.outboxEvent.count()).toBe(1);
    expect((await put("two")).body.error.code).toBe("CONFLICT");
  });
});

describe("(c) role comes from the database, not the token", () => {
  it("demotion takes effect on the next request", async () => {
    const boss = await admin();
    const create = (name: string) => app().post("/api/categories").set(boss.bearer).send({ name });
    expect((await create("one")).status).toBe(201);
    await prisma.user.update({ where: { id: boss.user.id }, data: { role: "VIEWER" } });
    expect((await create("two")).status).toBe(403);
  });
});

describe("(d) Google sign-in and unverified email", () => {
  const google = (payload: object) =>
    vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockImplementation((async () => ({
      getPayload: () => payload,
    })) as any);
  const signIn = () => app().post("/api/auth/google").send({ idToken: "invented" });

  it("does not link or create an account from an unverified address", async () => {
    const victim = await makeUser({ email: "victim@example.invalid" });
    for (const email_verified of [false, undefined]) {
      google({ sub: "g-attacker", email: victim.email, email_verified });
      expect((await signIn()).status).toBe(401);
    }
    google({ sub: "g-new", email: "new@example.invalid", email_verified: false });
    expect((await signIn()).status).toBe(401);
    expect((await prisma.user.findUnique({ where: { id: victim.id } }))?.googleId).toBeNull();
    expect(await prisma.user.count()).toBe(1);
  });

  it("links a verified address", async () => {
    const user = await makeUser({ email: "reader@example.invalid" });
    google({ sub: "g-1", email: user.email, email_verified: true });
    const res = await signIn();
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    expect((await prisma.user.findUnique({ where: { id: user.id } }))?.googleId).toBe("g-1");
  });
});

describe("(e) dummy admin seed", () => {
  const root = path.resolve(__dirname, "..");
  const seed = (env: NodeJS.ProcessEnv) =>
    execFileSync("npx", ["ts-node", "-r", "tsconfig-paths/register", "scripts/seed-dummy-admin.ts"], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: "pipe",
    });

  it("is refused in production and against a remote database", async () => {
    expect(() => seed({ NODE_ENV: "production" })).toThrow(/NODE_ENV is production/);
    const remote = "postgresql://u:p@db.remote.invalid:5432/x_test";
    expect(() => seed({ DATABASE_URL: remote, DIRECT_URL: remote })).toThrow(/non-local host/);
    expect(await prisma.user.count()).toBe(0);
  }, 60_000);
});
