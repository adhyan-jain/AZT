import { beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { changesResponse, feedResponse } from "@/modules/distribution/schemas";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);

const tokenPath = "/api/admin/feed-tokens";
const feedPath = "/api/v1/feed";
const changesPath = "/api/v1/changes";
type Staff = Awaited<ReturnType<typeof admin>>;
const pictureName = "00000000-0000-4000-8000-000000000005.webp";
const picture = `/api/media/${pictureName}`;

const denied = {
  draft: "DRAFT_HEADLINE_PRIVATE",
  body: "FULL_BODY_PRIVATE_TO_FEED",
  note: "INTERNAL_REVIEW_ANNOTATION",
  contact: "private-feed@example.invalid",
  rights: "LICENCE_CONTRACT_PRIVATE",
  storage: "PRIVATE_OBJECT_NAME",
  reason: "WITHDRAW_REASON_PRIVATE",
  digest: "b".repeat(64),
};

function assertSafe(value: unknown, secrets: string[] = []) {
  const names = /^(approvalHash|approvedAt|approvedById|approvedFileId|liveFileId|workingRevisionId|createdById|actorId|actorEmail|passwordHash|token|tokenHash|codeHash|source|sourcePath|storageKey|objectName|pdfUrl|sha256|uploadId|fileId|evidence|intakeMetadata|textContent|body|content|contentHash|reviewReason|withdrawReason|correctionNote|scheduledById|authorId|note|internalNotes|contact|email|phone|session)$/i;
  function walk(item: unknown) {
    if (!item || typeof item !== "object") return;
    for (const [key, child] of Object.entries(item)) {
      expect(key, key).not.toMatch(names);
      walk(child);
    }
  }
  walk(value);
  const text = JSON.stringify(value);
  for (const secret of [...Object.values(denied), ...secrets]) expect(text).not.toContain(secret);
}

async function createToken(who: Staff, scope: "BOTH" | "STORIES" | "ISSUES" = "BOTH") {
  const response = await app().post(tokenPath).set(who.bearer).set("Idempotency-Key", `new-${scope}`)
    .send({ label: "नमूना फ़ीड", scope }).expect(201);
  const { token, id } = response.body.data as { token: string; id: number };
  return { id, token, auth: { Authorization: `Bearer ${token}` } };
}

async function publishStory(who: Staff, image?: string) {
  const created = await app().post("/api/articles").set(who.bearer).send({
    title: "नया पुस्तकालय", excerpt: "आज पुस्तकालय खुला।", content: `<p>${denied.body}</p>`,
    featuredImage: image, imageAlt: image ? "पुस्तकालय का प्रवेश द्वार" : undefined,
  }).expect(201);
  const id: number = created.body.data.id;
  const url = `/api/articles/${id}`;
  const published = await app().post(`${url}/publish-now`).set(who.bearer).send({ expectedVersion: 1 }).expect(200);
  return { id, url, version: published.body.data.version as number };
}

async function publishIssue(who: Staff) {
  const created = await app().post("/api/editions").set(who.bearer).send({
    title: "जनवरी अंक", slug: "jan-issue", startDate: "2026-12-13", endDate: "2027-01-13",
  }).expect(201);
  const id: number = created.body.data.id;
  const url = `/api/editions/${id}`;
  const file = await prisma.editionFile.create({ data: {
    editionId: id, name: denied.storage, size: 100, sha256: denied.digest, pageCount: 1,
    evidence: { email: denied.contact }, state: "READY", validation: "VALIDATED",
    publicPdf: true, publicPdfSha256: denied.digest,
    pages: { create: { pageNumber: 1, state: "READY", textContent: denied.note } },
  } });
  await app().post(`${url}/approve`).set(who.bearer).send({
    fileId: file.id, sha256: denied.digest, clearedWholeFile: true, expectedVersion: 1,
  }).expect(200);
  await app().post(`${url}/release`).set(who.bearer).set("Idempotency-Key", "issue-release")
    .send({ expectedVersion: 2 }).expect(200);
  await app().post(`${url}/release`).set(who.bearer).set("Idempotency-Key", "issue-release")
    .send({ expectedVersion: 2 }).expect(200);
  return { id, url, version: 3 };
}

it("lists only the public projection and replays every cursor in journal order", async () => {
  const boss = await signedIn({ role: "ADMIN", email: denied.contact });
  const { auth, token } = await createToken(boss);
  const storyOnly = await createToken(boss, "STORIES");
  const issueOnly = await createToken(boss, "ISSUES");
  await prisma.mediaAsset.create({ data: {
    name: pictureName, objectName: denied.storage, rights: denied.rights, credit: denied.contact,
  } });
  const draft = await app().post("/api/articles").set(boss.bearer).send({ title: denied.draft }).expect(201);
  await app().post(`/api/articles/${draft.body.data.id}/publish-now`).set(boss.bearer).send({}).expect(409);
  const story = await publishStory(boss, picture);
  const issue = await publishIssue(boss);
  const live = await app().get(feedPath).set(auth).query({ limit: 1 }).expect(200);
  expect(live.headers["cache-control"]).toBe("private, no-store");
  const first = feedResponse.parse(live.body);
  expect(first.data).toMatchObject([{ id: story.id, kind: "STORY", media: [{ url: expect.stringContaining(picture) }] }]);
  const second = feedResponse.parse((await app().get(feedPath).set(auth).query({ cursor: first.nextCursor }).expect(200)).body);
  expect(second.data).toMatchObject([{ id: issue.id, kind: "ISSUE", revision: second.changeCursor,
    corrected: false, media: [{ url: expect.stringContaining("/jan-issue/cover") }] }]);
  expect(second.nextCursor).toBeNull();
  for (const [bearer, kind] of [[storyOnly.auth, "STORY"], [issueOnly.auth, "ISSUE"]] as const) {
    const { body } = await app().get(feedPath).set(bearer).expect(200);
    assertSafe(body, [token]);
    expect(feedResponse.parse(body).data.map((row) => row.kind)).toEqual([kind]);
    const result = await app().get(changesPath).set(bearer).expect(200);
    assertSafe(result.body, [token]);
    const changes = changesResponse.parse(result.body);
    expect(changes.data.map((row) => row.kind)).toEqual([kind]);
  }

  const working = await app().put(`${story.url}/draft`).set(boss.bearer)
    .send({ expectedVersion: story.version, title: denied.draft }).expect(200);
  const beforeCorrection = await app().get(feedPath).set(auth).expect(200);
  expect(feedResponse.parse(beforeCorrection.body).data[0].title).toBe("नया पुस्तकालय");
  assertSafe(beforeCorrection.body, [token]);
  const edited = await app().put(`${story.url}/draft`).set(boss.bearer)
    .send({ expectedVersion: working.body.data.version, title: "पुस्तकालय का नया समय" }).expect(200);
  await app().post(`${story.url}/publish-now`).set(boss.bearer)
    .send({ expectedVersion: edited.body.data.version, correctionNote: denied.note }).expect(200);
  await app().patch(issue.url).set(boss.bearer)
    .send({ expectedVersion: issue.version, description: "नया परिचय" }).expect(200);
  await app().post(`/api/admin/media/${pictureName}/revoke`).set(boss.bearer).send({ expectedVersion: 1 }).expect(200);

  const corrected = (await app().get(feedPath).set(auth).expect(200)).body;
  expect(feedResponse.parse(corrected).data).toMatchObject([
    { id: story.id, title: "पुस्तकालय का नया समय", corrected: true, media: [] },
    { id: issue.id, summary: "नया परिचय", corrected: true },
  ]);
  const current = (await app().get(changesPath).set(auth).query({ cursor: first.changeCursor }).expect(200)).body;
  expect(changesResponse.parse(current).data.map(({ action }) => action)).toEqual(["UPDATE", "UPDATE", "RIGHTS_REVOKED"]);
  expect(feedResponse.parse(corrected).data[1].revision).toBe(current.data[1].cursor);
  await app().post(`${story.url}/withdraw`).set(boss.bearer).send({ reason: denied.reason }).expect(200);
  await app().post(`${issue.url}/withdraw`).set(boss.bearer).send({ reason: denied.reason }).expect(200);

  const allResponse = await app().get(changesPath).set(auth).expect(200);
  const all = changesResponse.parse(allResponse.body);
  expect(all.data.map(({ action }) => action)).toEqual(["PUBLISH", "PUBLISH", "UPDATE", "UPDATE", "RIGHTS_REVOKED", "WITHDRAW", "WITHDRAW"]);
  for (const change of all.data) {
    expect(change.item).toEqual({ id: change.kind === "STORY" ? story.id : issue.id, status: "WITHDRAWN" });
  }
  for (let start = 0; start <= all.data.length; start++) {
    let cursor = start ? all.data[start - 1].cursor : "0";
    const seen = [];
    for (;;) {
      const page = await app().get(changesPath).set(auth).query({ cursor, limit: 2 }).expect(200);
      assertSafe(page.body, [token]);
      const batch = changesResponse.parse(page.body);
      seen.push(...batch.data);
      if (!batch.hasMore) break;
      expect(BigInt(batch.nextCursor)).toBeGreaterThan(BigInt(cursor));
      cursor = batch.nextCursor;
    }
    expect(seen).toEqual(all.data.slice(start));
  }
  for (const payload of [live.body, second, corrected, current, allResponse.body]) assertSafe(payload, [token]);
  expect(feedResponse.parse((await app().get(feedPath).set(auth).expect(200)).body).data).toEqual([]);
});

it("uses a one-time scoped secret, requires recent admin authentication and refuses revoked keys", async () => {
  const boss = await admin();
  const staff = await signedIn();
  await prisma.roleGrant.createMany({ data: ["feed.manage", "site.manage"].map((permission) => ({
    userId: staff.user.id, permission, scopeType: "GLOBAL", reason: "परीक्षण",
  })) });
  await app().get(tokenPath).set(staff.bearer).expect(403);
  await app().post(tokenPath).set(staff.bearer).send({ label: "नमूना फ़ीड", scope: "BOTH" }).expect(403);
  await app().get(feedPath).set(boss.bearer).expect(401);
  const { id, token, auth } = await createToken(boss);
  await app().delete(`${tokenPath}/${id}`).set(staff.bearer).expect(403);
  const stored = await prisma.feedToken.findUniqueOrThrow({ where: { id } });
  expect(stored.tokenHash).toBe(sha256(token));
  const listed = (await app().get(tokenPath).set(boss.bearer).expect(200)).body;
  expect(listed.data).toEqual([expect.objectContaining({ id, scope: "BOTH" })]);
  assertSafe(listed, [token, stored.tokenHash]);
  await app().post(tokenPath).set(boss.bearer).set("Idempotency-Key", "new-BOTH")
    .send({ label: "नमूना फ़ीड", scope: "BOTH" }).expect(409);
  expect(await prisma.feedToken.count()).toBe(1);
  expect(await prisma.idempotencyKey.findFirst({ where: { command: "feedToken.create" } }))
    .toMatchObject({ response: null });
  const stale = new Date(clock.now().getTime() - 16 * 60_000);
  await prisma.session.update({ where: { id: boss.sessionId }, data: { recentAuthAt: stale } });
  await app().get(tokenPath).set(boss.bearer).expect(403);
  await app().post(tokenPath).set(boss.bearer).send({ label: "नमूना फ़ीड", scope: "BOTH" }).expect(403);
  const rejected = await app().delete(`${tokenPath}/${id}`).set(boss.bearer).expect(403);
  expect(rejected.body.error.details.requires).toBe("reauth");
  await app().get(feedPath).set(auth).expect(200);
  await prisma.session.update({ where: { id: boss.sessionId }, data: { recentAuthAt: clock.now() } });
  await app().delete(`${tokenPath}/${id}`).set(boss.bearer).expect(200);
  await app().get(feedPath).set(auth).expect(401);
  await app().get(changesPath).set(auth).expect(401);
  await app().post(feedPath).set(auth).expect(404);
});

it("journals a rights removal for a managed legacy issue cover", async () => {
  const boss = await admin();
  const { auth } = await createToken(boss, "ISSUES");
  await prisma.mediaAsset.create({ data: { name: pictureName, objectName: denied.storage, rights: denied.rights } });
  const issue = await prisma.edition.create({ data: {
    title: "पुराना अंक", slug: "old-issue", publication: "LIVE", releasedAt: clock.now(),
    pdfUrl: denied.storage, coverImage: picture,
  } });
  const before = await app().get(feedPath).set(auth).expect(200);
  expect(feedResponse.parse(before.body).data).toMatchObject([{ id: issue.id, revision: null, corrected: false,
    media: [{ url: expect.stringContaining(picture) }] }]);
  await app().post(`/api/admin/media/${pictureName}/revoke`).set(boss.bearer).send({ expectedVersion: 1 }).expect(200);
  const result = await app().get(changesPath).set(auth).expect(200);
  expect(changesResponse.parse(result.body).data).toMatchObject([
    { kind: "ISSUE", action: "RIGHTS_REVOKED", item: { id: issue.id, status: "LIVE", media: [] } },
  ]);
  assertSafe(before.body);
  assertSafe(result.body);
});

it.each(["uploaded", "legacy"])("removes a %s issue cover when a linked story is withdrawn", async (kind) => {
  const boss = await admin();
  const { auth } = await createToken(boss, "ISSUES");
  if (kind === "uploaded") {
    await publishIssue(boss);
  } else {
    await prisma.mediaAsset.create({ data: { name: pictureName, objectName: denied.storage } });
    await prisma.edition.create({ data: {
      title: "पुराना अंक", slug: "jan-issue", publication: "LIVE", releasedAt: clock.now(),
      pdfUrl: denied.storage, coverImage: picture,
    } });
  }
  const issue = await prisma.edition.findUniqueOrThrow({ where: { slug: "jan-issue" } });
  const story = await prisma.article.create({ data: {
    title: "जनवरी की खबर", slug: "jan-story", publication: "LIVE", isPublished: true,
    editionId: issue.id, pdfPageNumber: 1,
    ...(issue.liveFileId ? { pageLinks: { create: { editionFileId: issue.liveFileId, pageNumber: 1 } } } : {}),
  } });
  const initial = feedResponse.parse((await app().get(feedPath).set(auth).expect(200)).body);
  const [live] = initial.data;
  expect(live.media).toHaveLength(1);
  const issuePath = "/api/editions/jan-issue";
  expect((await app().get(issuePath).expect(200)).body.data.shareImage).toEqual(expect.any(String));

  await app().post(`/api/articles/${story.id}/withdraw`).set(boss.bearer)
    .send({ expectedVersion: story.version, reason: denied.reason }).expect(200);
  const changes = changesResponse.parse((await app().get(changesPath).set(auth)
    .query({ cursor: initial.changeCursor }).expect(200)).body);
  expect(changes.data).toMatchObject([
    { kind: "ISSUE", action: "RIGHTS_REVOKED", item: { ...live, media: [] } },
  ]);
  expect(feedResponse.parse((await app().get(feedPath).set(auth).expect(200)).body).data).toEqual([{ ...live, media: [] }]);
  const issuePage = await app().get(issuePath).expect(200);
  expect(issuePage.headers["cache-control"]).toBe("no-store");
  expect(issuePage.body.data).toMatchObject({ printAvailable: false, coverImage: null, coverThumb: null, shareImage: null });
  await app().head(kind === "uploaded" ? `${issuePath}/cover` : picture).expect(404);
});

it("drops an expired picture from both live and historical projections", async () => {
  const now = clock.now();
  const time = vi.spyOn(clock, "now").mockReturnValue(now);
  try {
    const boss = await admin();
    const { auth } = await createToken(boss);
    const expires = new Date(now.getTime() + 60_000);
    await prisma.mediaAsset.create({ data: { name: pictureName, objectName: denied.storage, rightsExpiresAt: expires } });
    await publishStory(boss, picture);
    const before = await app().get(changesPath).set(auth).expect(200);
    expect(changesResponse.parse(before.body).data).toMatchObject([{ item: { media: [{ expiresAt: expires.toISOString() }] } }]);
    time.mockReturnValue(expires);
    const after = await app().get(changesPath).set(auth).expect(200);
    expect(changesResponse.parse(after.body).data).toMatchObject([{ cursor: before.body.data[0].cursor, item: { media: [] } }]);
    expect((await app().get(feedPath).set(auth).expect(200)).body.data).toMatchObject([{ media: [] }]);
    assertSafe(before.body);
    assertSafe(after.body);
  } finally {
    time.mockRestore();
  }
});
