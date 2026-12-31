import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { writeAudit } from "@/lib/command";
import { claim } from "@/jobs/queue";
import { pruneAnalytics } from "@/modules/analytics/commands";
import { purgeMedia } from "@/modules/operations/jobs";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());
const now = new Date("2026-12-20T10:00:00Z");
const day = 86_400_000;

async function staff(permission: string, scopeType: "GLOBAL" | "EDITION" = "GLOBAL", scopeId?: string) {
  const who = await signedIn();
  await prisma.roleGrant.create({ data: { userId: who.user.id, permission, scopeType, scopeId } });
  return who;
}

async function draft(id: number, editionId?: number, state: "DRAFT" | "IN_REVIEW" = "DRAFT") {
  const article = await prisma.article.create({ data: { title: "नगर की खबर", slug: randomUUID(), createdById: id, editionId } });
  const working = await prisma.articleRevision.create({ data: {
    articleId: article.id, number: 1, title: article.title, state, contentHash: "test", regionIds: [], communityIds: [], categoryIds: [],
  } });
  return prisma.article.update({ where: { id: article.id }, data: { workingRevisionId: working.id } });
}

it("applies the saved analytics retention to daily aggregates", async () => {
  vi.spyOn(clock, "now").mockReturnValue(now);
  const owner = await admin();
  const overview = await app().get("/api/admin/operations").set(owner.bearer).expect(200);
  const { id: _id, ...config } = overview.body.data.config;
  expect(config.analyticsDays).toBe(365);
  const saved = await app().put("/api/admin/operations/settings").set(owner.bearer)
    .send({ ...config, analyticsDays: 2 }).expect(200);
  expect(saved.body.data.analyticsDays).toBe(2);
  await prisma.analyticsDaily.createMany({ data: [2, 3].map((age) => ({ date: new Date(+now - age * day), metric: "download" })) });
  await expect(prisma.$transaction(pruneAnalytics)).resolves.toBe(1);
  expect(await prisma.analyticsDaily.count()).toBe(1);
});

it("counts only in-scope dashboard work and omits blocks without permission", async () => {
  vi.spyOn(clock, "now").mockReturnValue(now);
  const owner = await admin();
  const editions = await Promise.all(["नगर", "जिला"].map((title) => prisma.edition.create({
    data: { title, slug: randomUUID(), startDate: new Date("2026-12-12T18:30:00Z"), endDate: new Date("2027-01-12T18:30:00Z") },
  })));
  const [one, two] = editions;
  const publisher = await signedIn();
  await prisma.roleGrant.create({ data: { userId: publisher.user.id, roleKey: "publisher", scopeType: "EDITION", scopeId: String(one.id) } });
  const contributor = await signedIn();
  await prisma.roleGrant.create({ data: { userId: contributor.user.id, roleKey: "contributor" } });
  const analyst = await staff("analytics.aggregate.read");
  await draft(owner.user.id, one.id, "IN_REVIEW");
  await draft(owner.user.id, two.id, "IN_REVIEW");
  await draft(contributor.user.id, one.id);
  await prisma.job.create({ data: { type: "site.links", dedupeKey: "test", status: "DEAD" } });

  const desk = async (bearer: Record<string, string>) => (await app().get("/api/admin/dashboard").set(bearer).expect(200)).body.data;
  const boss = await desk(owner.bearer);
  expect(boss.approvals.data.count).toBe(2);
  expect(boss.jobs.data.count).toBe(1);
  expect(boss.activity).toBeDefined();
  const scoped = await desk(publisher.bearer);
  expect(scoped.approvals.data.count).toBe(1);
  expect(scoped.due.data.count).toBe(1);
  expect(scoped.jobs).toBeUndefined();
  expect(scoped.activity).toBeUndefined();
  const writer = await desk(contributor.bearer);
  expect(writer.tasks.data.count).toBe(1);
  expect(writer.approvals).toBeUndefined();
  expect(await desk(analyst.bearer)).toEqual({});
});

it("permits audit export only with audit.read and never exposes hashes, contacts or free-form reasons", async () => {
  const owner = await admin();
  const auditor = await staff("audit.read");
  const analyst = await staff("analytics.aggregate.read");
  const marker = "audit.privacy-fixture";
  const row = await prisma.auditEvent.create({ data: {
    actorType: "user", actorId: owner.user.id, action: marker, resourceType: "User", resourceId: "1",
    reason: "internal detail 9876543210", diff: { passwordHash: "secret-hash", email: "private@example.invalid",
      contact: { phone: "9876543210" }, role: { from: "VIEWER", to: "ADMIN" }, token: "secret-token" },
  } });
  const url = `/api/admin/changes/export.csv?actor=${owner.user.id}&action=${marker}`;
  await app().get(url).set(analyst.bearer).expect(403);
  const exported = await app().get(url).set(auditor.bearer).expect(200);
  const detail = await app().get(`/api/admin/changes/${row.id}`).set(auditor.bearer).expect(200);
  expect(detail.body.data.diff).toEqual({ role: { from: "VIEWER", to: "ADMIN" } });
  expect(exported.text).toContain("VIEWER");
  expect(exported.text + JSON.stringify(detail.body)).not.toMatch(/secret-|private@example|9876543210|internal detail/);
  expect(await prisma.auditEvent.count({ where: { actorId: auditor.user.id, action: "audit.export" } })).toBe(1);
});

it("names people for auditors, titles only for admins, and keeps logins out of the plain list", async () => {
  const owner = await admin();
  await prisma.user.update({ where: { id: owner.user.id }, data: { name: "नमूना संपादक" } });
  const auditor = await staff("audit.read");
  const story = await draft(owner.user.id);
  const event = { actorType: "user" as const, actorId: owner.user.id };
  const changed = await prisma.auditEvent.create({ data: { ...event, action: "article.update", resourceType: "Article", resourceId: String(story.id) } });
  const login = await prisma.auditEvent.create({ data: { ...event, action: "auth.login", resourceType: "User", resourceId: String(owner.user.id) } });
  const list = async (bearer: Record<string, string>, query = "") =>
    (await app().get(`/api/admin/changes${query}`).set(bearer).expect(200)).body.data as { id: number }[];
  const find = async (bearer: Record<string, string>) => (await list(bearer)).find(({ id }) => id === changed.id);
  expect(await find(owner.bearer)).toMatchObject({ actorName: "नमूना संपादक", title: story.title });
  expect(await find(auditor.bearer)).toMatchObject({ actorName: "नमूना संपादक", title: null });
  expect((await list(owner.bearer)).some(({ id }) => id === login.id)).toBe(false);
  expect((await list(owner.bearer, "?q=auth.login")).some(({ id }) => id === login.id)).toBe(true);
});

it("retries a dead job once using a shared idempotency key and leaves the same queue record", async () => {
  const owner = await admin();
  const analyst = await staff("analytics.aggregate.read");
  const job = await prisma.job.create({ data: { type: "site.links", dedupeKey: "once", status: "DEAD", attempts: 5, lastError: "/private/path" } });
  const url = `/api/admin/operations/jobs/${job.id}/retry`;
  const retry = (who: typeof owner) => app().post(url).set(who.bearer).set("Idempotency-Key", "same-key").send({ confirmation: String(job.id) });
  await retry(analyst).expect(403);
  const responses = await Promise.all([retry(owner).expect(200), retry(owner).expect(200)]);
  expect(responses[0].body).toEqual(responses[1].body);
  const current = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
  expect(current).toMatchObject({ status: "QUEUED", attempts: 0, lastError: null });
  expect(await prisma.job.count({ where: { dedupeKey: job.dedupeKey } })).toBe(1);
  expect(await prisma.auditEvent.count({ where: { action: "operations.job.retry", resourceId: String(job.id) } })).toBe(1);
});

it("never purges referenced or young media, with a second check at execution", async () => {
  vi.spyOn(clock, "now").mockReturnValue(now);
  const owner = await admin();
  const add = async (age: number) => {
    const name = `${randomUUID()}.webp`;
    await prisma.mediaAsset.create({ data: { name, objectName: name, createdAt: new Date(+now - day * age) } });
    return name;
  };
  const [young, referenced, late, eligible, recentVersion] = await Promise.all([add(2), add(8), add(8), add(8), add(8)]);
  const article = await draft(owner.user.id);
  const reference = async (name: string) => prisma.articleRevision.update({ where: { id: article.workingRevisionId! },
    data: { content: `<img src="/api/media/${name}" alt="तस्वीर">` } });
  await reference(referenced);
  await prisma.mediaVersion.create({ data: { assetName: recentVersion, objectName: `${randomUUID()}.webp`, createdAt: now } });
  const files = (await app().get("/api/admin/operations/orphans").set(owner.bearer).expect(200)).body.data;
  expect(files.map(({ name }: { name: string }) => name).sort()).toEqual([late, eligible].sort());
  const queue = (name: string) => app().post(`/api/admin/operations/orphans/${name}/purge`).set(owner.bearer).send({ confirmation: name });
  for (const name of [young, referenced, recentVersion]) await queue(name).expect(409);
  await queue(late).expect(202);
  await queue(eligible).expect(202);
  await reference(late);
  const remove = vi.fn(async () => undefined);
  const inspect = vi.fn(async () => '"aged"');
  for (let i = 0; i < 2; i++) {
    const job = await claim(prisma, ["operations.media.purge"], "ops-test");
    await purgeMedia(job!, "ops-test", { inspect, remove });
  }
  expect(inspect.mock.calls).toEqual([[eligible]]);
  expect(remove.mock.calls).toEqual([[eligible, '"aged"']]);
  expect(await prisma.mediaAsset.findUnique({ where: { name: late } })).toMatchObject({ purgedAt: null });
});

it("rejects unknown analytics metrics and keeps only permitted, anonymous daily totals", async () => {
  vi.spyOn(clock, "now").mockReturnValue(now);
  const post = (payload: unknown, extra: Record<string, string> = {}) => app().post("/api/analytics")
    .set({ "Sec-Fetch-Site": "same-origin", "User-Agent": "fake-private-agent", "X-Forwarded-For": "198.51.100.42", ...extra })
    .send(payload as object);
  await post({ metric: "tracking", email: "private@example.invalid" }).expect(400);
  await post({ metric: "returning_readership", returning: true, userAgent: "fake-private-agent" }).expect(400);
  await post({ metric: "returning_readership", returning: true }, { "Sec-Fetch-Site": "same-site" }).expect(403);
  await post({ metric: "returning_readership", returning: true }, { "Sec-GPC": "1" }).expect(204);
  await post({ metric: "returning_readership", returning: true }, { DNT: "1" }).expect(204);
  await post({ metric: "empty_search", term: "private@example.invalid" }).expect(204);
  await post({ metric: "empty_search", term: "नाम १२३४५६७" }).expect(204);
  await post({ metric: "empty_search", term: " नगर   सभा " }).expect(204);
  await post({ metric: "returning_readership", returning: true }).expect(204);
  const rows = await prisma.analyticsDaily.findMany({ orderBy: { metric: "asc" } });
  expect(rows).toMatchObject([{ metric: "empty_search", subjectType: "term", subjectId: "नगर सभा", count: 1 },
    { metric: "returning_readership", subjectType: "device", subjectId: "yes", count: 1 }]);
  expect(await prisma.rateLimitCounter.count()).toBe(0);
  const analyst = await staff("analytics.aggregate.read");
  const report = await app().get("/api/admin/analytics?from=2026-12-20&to=2026-12-20").set(analyst.bearer).expect(200);
  expect(report.body.data.map(({ metric }: { metric: string }) => metric)).toEqual(["returning_readership"]);
  const exported = await app().get("/api/admin/analytics/export.csv?from=2026-12-20&to=2026-12-20").set(analyst.bearer).expect(200);
  expect(exported.text).not.toContain("नगर सभा");
});

it("delivers CMS notifications only to staff who can still see the object and accept the kind", async () => {
  const owner = await admin();
  const writer = await staff("revision.view");
  const outsider = await staff("analytics.aggregate.read");
  const article = await draft(owner.user.id);
  const signal = (userId: number) => prisma.$transaction((tx) => writeAudit(tx, owner.user.id, randomUUID(), {
    action: "article.assign", resourceType: "Article", resourceId: article.id, diff: { userId },
  }));
  await signal(writer.user.id);
  await signal(outsider.user.id);
  const note = await prisma.cmsNotification.findFirstOrThrow({ where: { userId: writer.user.id } });
  expect(await prisma.cmsNotification.count({ where: { userId: outsider.user.id } })).toBe(0);
  await app().patch(`/api/admin/notifications/${note.id}`).set(outsider.bearer).send({ read: true }).expect(404);
  await app().patch(`/api/admin/notifications/${note.id}`).set(writer.bearer).send({ read: true }).expect(200);
  await app().put("/api/admin/notifications/preferences/ASSIGNED").set(writer.bearer).send({ enabled: false }).expect(200);
  await signal(writer.user.id);
  expect(await prisma.cmsNotification.count({ where: { userId: writer.user.id } })).toBe(1);
  await prisma.roleGrant.create({ data: { userId: writer.user.id, permission: "analytics.aggregate.read" } });
  await prisma.roleGrant.deleteMany({ where: { userId: writer.user.id, permission: "revision.view" } });
  const list = await app().get("/api/admin/notifications").set(writer.bearer).expect(200);
  expect(list.body).toMatchObject({ unread: 0, data: [] });
});

it("republishes the previously approved story through its release command", async () => {
  const owner = await admin();
  const item = await app().post("/api/articles").set(owner.bearer).send({
    title: "मोहल्ले में नया पुस्तकालय", content: "<p>आज उद्घाटन हुआ।</p>",
  }).expect(201);
  const { id, slug } = item.body.data;
  await app().post(`/api/articles/${id}/publish-now`).set(owner.bearer).send({}).expect(200);
  const before = await prisma.article.findUniqueOrThrow({ where: { id } });
  const withdrawn = await app().post(`/api/articles/${id}/withdraw`).set(owner.bearer).send({ reason: "इस खबर की फिर जाँच करनी है" }).expect(200);
  const bin = await app().get("/api/admin/restore?kind=story").set(owner.bearer).expect(200);
  expect(bin.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id, republish: true, endpoint: `/api/articles/${id}/release` })]));
  await app().post(`/api/articles/${id}/release`).set(owner.bearer).send({ expectedVersion: withdrawn.body.data.version, restore: true }).expect(200);
  await app().get(`/api/articles/${slug}`).expect(200);
  expect(await prisma.article.findUniqueOrThrow({ where: { id } })).toMatchObject({ liveRevisionId: before.liveRevisionId, publication: "LIVE" });
});
