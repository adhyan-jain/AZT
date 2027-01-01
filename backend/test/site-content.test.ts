import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { s3Client } from "@/lib/s3";
import { type SiteState } from "@/generated/prisma/client";
import { runSiteJobs } from "@/modules/site/links";
import { siteSchemas } from "@/modules/site/schemas";
import { ROLES } from "@/policy";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

const originalClock = clock.now;
const start = new Date("2026-12-31T10:00:00Z");
const main = "/api/admin/site";
const desk = `${main}/documents`;
const page = `${main}/pages`;
const anon = "/api/site";
type Who = Awaited<ReturnType<typeof signedIn>>;

beforeEach(async () => {
  await resetDb();
  clock.now = () => start;
});
afterEach(() => {
  clock.now = originalClock;
  vi.restoreAllMocks();
});

const put = (who: Who, path: string, body: object) => app().put(path).set(who.bearer).send(body);
const post = (who: Who, path: string, body: object) => app().post(path).set(who.bearer).send(body);
const draft = (who: Who, path: string, payload: object, expectedVersion = 0) => put(who, path, { expectedVersion, payload });
const publish = (who: Who, path: string, revision: { id: number; version: number }, activation: object = {}) =>
  post(who, `${path}/activate`, { revisionId: revision.id, expectedVersion: revision.version, ...activation });
const notice = (text: string) => ({ text, start: null, end: null });
const state = (id: number, value: SiteState) => expect(prisma.siteRevision.findUnique({ where: { id }, select: { state: true } })).resolves.toEqual({ state: value });
const siteEditor = async () => {
  const who = await signedIn();
  const grant = await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey: "site_editor" } });
  return { who, grant };
};

it("validates by kind and rejects cyclic menu structures, unsafe targets and invalid dates", async () => {
  const boss = await admin();
  const group = (href: string) => ({ label: "मुख्य", items: [{ label: "लिंक", href }] });
  for (const href of ["//elsewhere.invalid", "https://elsewhere.invalid", "/x/../admin/site", "/%61dmin/site", "/%5Celsewhere.invalid", "/%zz"]) {
    expect((await draft(boss, `${desk}/menus`, { groups: [group(href)] })).status).toBe(400);
  }
  const nested = { groups: [{ ...group("/"), items: [{ ...group("/").items[0], group: "मुख्य" }] }] };
  expect((await draft(boss, `${desk}/menus`, nested)).status).toBe(400);
  expect((await draft(boss, `${desk}/menus`, { groups: [group("/"), group("/about")] })).status).toBe(400);
  expect((await draft(boss, `${desk}/home`, { blocks: [{ type: "topic", title: "विषय", limit: 0, fallback: "other" }] })).status).toBe(400);
  expect((await draft(boss, `${desk}/notice`, { text: "सूचना", start: "2026-12-31T14:00:00Z", end: "2026-12-31T13:00:00Z" })).status).toBe(400);
  expect(await prisma.siteRevision.count()).toBe(0);
});

it("validates story circle labels, limits and image names and accepts older home payloads", () => {
  const home = siteSchemas.home;
  const stories = Array.from({ length: 20 }, (_, i) => ({
    label: String(i).padStart(40, "a"), storyIds: Array.from({ length: 15 }, (_, j) => 15 - j),
  }));
  expect(home.parse({ blocks: [] })).toEqual({ blocks: [], stories: [] });
  expect(home.parse({ blocks: [], stories }).stories[0]).toEqual({ ...stories[0], hidden: false, cover: null });
  for (const invalid of [
    [{ label: "News" }, { label: " News " }],
    [{ label: "   " }],
    [{ label: "a".repeat(41) }],
    [...stories, { label: "One too many" }],
    [{ label: "Too many stories", storyIds: [...stories[0].storyIds, 16] }],
    [{ label: "Invalid story", storyIds: [0] }],
    [{ label: "Invalid cover", cover: "11111111-1111-4111-8111-111111111111.pdf" }],
  ]) expect(home.safeParse({ blocks: [], stories: invalid }).success).toBe(false);
  const duplicate = home.safeParse({ blocks: [], stories: [{ label: "News" }, { label: " News " }] });
  expect(duplicate.error?.issues[0].path).toEqual(["stories", 1, "label"]);
});

it("previews draft circles, publishes them in order, and limits cover access to visible live use", async () => {
  const boss = await admin();
  const path = `${desk}/home`;
  const [cover, hiddenCover, emptyCover] = [1, 2, 3].map((n) => `${n}1111111-1111-4111-8111-111111111111.webp`);
  await prisma.mediaAsset.createMany({ data: [cover, hiddenCover, emptyCover].map((name) => ({ name, objectName: name })) });
  const stream = vi.spyOn(s3Client, "send").mockImplementation(async () => ({
    Body: Readable.from(Buffer.from("fixture")), ContentLength: 7,
  }));
  const story = await prisma.article.create({ data: { title: "छपी खबर", slug: "circle-story", isPublished: true, publication: "LIVE" } });
  const unpublished = await prisma.article.create({ data: { title: "मसौदा", slug: "circle-draft" } });
  const stories = [
    { label: "Top stories", hidden: false, storyIds: [unpublished.id, story.id], cover },
    { label: "Hidden", hidden: true, storyIds: [story.id], cover: hiddenCover },
    { label: "More stories", hidden: false, storyIds: [story.id], cover: null },
    { label: "Empty", hidden: false, storyIds: [], cover: emptyCover },
  ];
  await prisma.siteDocument.create({ data: { key: "home", version: 1 } });
  const old = await prisma.siteRevision.create({ data: {
    documentKey: "home", version: 1, state: "LIVE", payload: { blocks: [] }, activateAt: start,
  } });
  expect((await app().get(anon)).body.data.home.stories).toEqual([]);
  const saved = await draft(boss, path, { blocks: [], stories }, 1);
  expect(saved.status).toBe(200);
  const preview = await post(boss, `${path}/preview`, { payload: { blocks: [], stories } });
  expect(preview.body.data.stories).toEqual(stories);
  expect((await app().get(anon)).body.data.home.stories).toEqual([]);
  expect((await app().get(`/api/media/${cover}`)).status).toBe(404);

  const live = await publish(boss, path, saved.body.data.revision);
  expect(live.status).toBe(200);
  expect((await app().get(anon)).body.data.home.stories).toEqual([{ ...stories[0], storyIds: [story.id] }, stories[2]]);
  expect((await app().get(`/api/media/${cover}`)).status).toBe(200);
  expect((await app().get(`/api/media/${hiddenCover}`)).status).toBe(404);
  expect((await app().get(`/api/media/${emptyCover}`)).status).toBe(404);
  await prisma.mediaAsset.update({ where: { name: cover }, data: { rightsExpiresAt: start } });
  expect((await app().get(anon)).body.data.home.stories[0].cover).toBeNull();
  await prisma.mediaAsset.update({ where: { name: cover }, data: { rightsExpiresAt: null } });

  await prisma.article.update({ where: { id: story.id }, data: { publication: "WITHDRAWN", isPublished: false } });
  expect((await app().get(`/api/media/${cover}`)).status).toBe(404);
  expect((await app().get(anon)).body.data.home.stories).toEqual([]);
  expect(stream).toHaveBeenCalledTimes(1);

  const rollback = await post(boss, `${path}/rollback`, { expectedVersion: live.body.data.version, revisionId: old.id });
  expect(rollback.status).toBe(200);
  expect((await app().get(anon)).body.data.home.stories).toEqual([]);
});

it("keeps drafts private, previews sanitised content, activates, expires and rolls back a copy", async () => {
  const boss = await admin();
  const path = `${page}/privacy`;
  const empty = await draft(boss, path, { title: "गोपनीयता", body: "", seo: {} });
  expect(empty.status).toBe(200);
  expect((await publish(boss, path, empty.body.data.revision)).status).toBe(409);
  const first = { title: "पहली प्रति", body: '<p>नीति</p><script>alert(1)</script>', seo: {} };
  const saved = await draft(boss, path, first, 1);
  expect(saved.status).toBe(200);
  const preview = await post(boss, `${path}/preview`, { payload: first });
  expect(preview.body.data.body).toBe("<p>नीति</p>");
  expect((await app().get(`${anon}/pages/privacy`)).status).toBe(404);
  const live = await publish(boss, path, saved.body.data.revision);
  expect(live.body.data.revision.state).toBe("LIVE");
  const second = await draft(boss, path, { ...first, title: "दूसरी प्रति" }, live.body.data.version);
  const current = await publish(boss, path, second.body.data.revision, { deactivateAt: "2026-12-31T11:00:00Z" });
  expect(current.status).toBe(200);
  expect((await app().get(`${anon}/pages/privacy`)).body.data.title).toBe("दूसरी प्रति");
  await state(live.body.data.revision.id, "ARCHIVED");
  clock.now = () => new Date("2026-12-31T11:00:00Z");
  expect((await app().get(`${anon}/pages/privacy`)).status).toBe(404);
  const rollback = await post(boss, `${path}/rollback`, { expectedVersion: current.body.data.version, revisionId: live.body.data.revision.id });
  expect(rollback.status).toBe(200);
  expect(rollback.body.data.revision.id).not.toBe(live.body.data.revision.id);
  expect((await app().get(`${anon}/pages/privacy`)).body.data.title).toBe("पहली प्रति");
  expect(await prisma.auditEvent.count({ where: { action: "site.rollback", actorId: boss.user.id } })).toBe(1);
});

it("keeps legacy publication payloads readable and exposes a new tagline only after activation", async () => {
  const boss = await admin();
  const path = `${desk}/publication`;
  const legacy = { title: "नगर पत्र", description: "News from the neighbourhood", details: "" };
  expect((await draft(boss, path, { ...legacy, tagline: "a".repeat(301) })).status).toBe(400);
  const first = await draft(boss, path, legacy);
  expect(first.status).toBe(200);
  expect((await app().get(anon)).body.data.publication).toBeUndefined();
  const live = await publish(boss, path, first.body.data.revision);
  expect(live.status).toBe(200);
  expect((await app().get(anon)).body.data.publication).toEqual(legacy);

  const changed = { ...legacy, title: "नगर समाचार", description: "Local news and events", tagline: "Your local paper" };
  const second = await draft(boss, path, { ...changed, tagline: `  ${changed.tagline}  ` }, live.body.data.version);
  expect(second.status).toBe(200);
  expect((await app().get(anon)).body.data.publication).toEqual(legacy);
  expect((await publish(boss, path, second.body.data.revision)).status).toBe(200);
  expect((await app().get(anon)).body.data.publication).toEqual(changed);
});

it("uses the new live document on the next read even if the previous payload was cached", async () => {
  const boss = await admin();
  const path = `${desk}/notice`;
  const first = await draft(boss, path, notice("पहली सूचना"));
  const firstLive = await publish(boss, path, first.body.data.revision);
  expect(firstLive.status).toBe(200);
  expect((await app().get(anon)).body.data.notice.text).toBe("पहली सूचना");
  const second = await draft(boss, path, notice("नई सूचना"), firstLive.body.data.version);
  expect((await publish(boss, path, second.body.data.revision)).status).toBe(200);
  expect((await app().get(anon)).body.data.notice.text).toBe("नई सूचना");
});

it("publishes a due revision immediately and revalidates the grants and data of other due jobs", async () => {
  const boss = await admin();
  const editor = await siteEditor();
  const activateAt = "2026-12-31T11:00:00Z";
  const schedule = async (actor: Who, path: string, content: object) => {
    const saved = await draft(actor, path, content);
    expect(saved.status).toBe(200);
    const scheduled = await publish(actor, path, saved.body.data.revision, { activateAt });
    expect(scheduled.status).toBe(200);
    return scheduled.body.data.revision.id as number;
  };
  const story = await prisma.article.create({ data: { title: "पिन", slug: "pin", isPublished: true } });
  const home = await schedule(boss, `${desk}/home`, { blocks: [{ type: "lead", title: "मुख्य", pinnedIds: [story.id] }] });
  const blocked = await schedule(editor.who, `${desk}/footer`, { description: "परिचय", groups: [] });
  const due = await schedule(boss, `${desk}/notice`, notice("आज की सूचना"));
  await runSiteJobs("site-test");
  await state(due, "DRAFT");
  expect((await app().get(anon)).body.data.notice).toBeNull();
  await prisma.roleGrant.update({ where: { id: editor.grant.id }, data: { revokedAt: start } });
  await prisma.article.update({ where: { id: story.id }, data: { isPublished: false } });
  clock.now = () => new Date(activateAt);
  await runSiteJobs("site-test");
  await state(home, "ARCHIVED");
  await state(blocked, "ARCHIVED");
  await state(due, "LIVE");
  const result = (await app().get(anon)).body.data;
  expect(result.notice.text).toBe("आज की सूचना");
  expect(result.footer).toBeUndefined();
  expect(result.home).toBeUndefined();
});

it("keeps draft histories private, requires timeline evidence, and projects only public fields", async () => {
  const boss = await admin();
  const entry = { date: "2026", title: "पहली प्रविष्टि", text: "विवरण", pictureName: null, evidenceName: null, evidenceText: "निजी प्रमाण", confirmed: false };
  const saved = await put(boss, `${main}/timeline/0`, { ...entry, expectedVersion: 0 });
  expect(saved.status).toBe(200);
  const path = `${main}/timeline/${saved.body.data.id}`;
  const member = await put(boss, `${main}/team/0`, { name: "सदस्य", role: "भूमिका", from: "2025", to: null, photoName: null, bio: "", order: 0, expectedVersion: 0, confirmed: false });
  expect(member.status).toBe(200);
  expect((await app().get(`${anon}/timeline`)).body.data).toEqual([]);
  expect((await app().get(`${anon}/team`)).body.data).toEqual([]);
  expect((await put(boss, path, { ...entry, confirmed: true, evidenceText: "", expectedVersion: 1 })).status).toBe(400);
  expect((await put(boss, path, { ...entry, confirmed: true, expectedVersion: 1 })).status).toBe(200);
  expect((await app().get(`${anon}/timeline`)).body.data).toEqual([
    { id: saved.body.data.id, date: entry.date, title: entry.title, text: entry.text, picture: null },
  ]);
});

it("keeps draft gallery media private and revokes it from the stream, public content, stories and share pictures", async () => {
  const boss = await admin();
  const name = "11111111-1111-4111-8111-111111111111.webp";
  const url = `/api/media/${name}`;
  await prisma.mediaAsset.create({ data: { name, objectName: name, alt: "तस्वीर" } });
  const stream = vi.spyOn(s3Client, "send").mockImplementation(async () => ({
    Body: Readable.from(Buffer.from("fixture")), ContentLength: 7,
  }));
  const gallery = { title: "समारोह", collectionSlug: null, coverName: name, items: [{ assetName: name, caption: "गैलरी का कैप्शन" }], state: "DRAFT" };
  expect((await put(boss, `${main}/galleries/photos`, { ...gallery, expectedVersion: 0 })).status).toBe(200);
  expect((await app().get(`${anon}/galleries`)).body.data).toEqual([]);
  expect((await app().get(`${anon}/galleries/photos`)).status).toBe(404);
  expect((await app().get(url)).status).toBe(404);
  expect(stream).not.toHaveBeenCalled();
  expect((await put(boss, `${main}/galleries/photos`, { ...gallery, expectedVersion: 1, state: "PUBLISHED" })).status).toBe(200);
  expect((await app().get(url)).status).toBe(200);
  expect((await app().get(`${anon}/galleries/photos`)).body.data.items[0].caption).toBe("गैलरी का कैप्शन");
  const doc = await draft(boss, `${desk}/seo`, { picture: name });
  expect((await publish(boss, `${desk}/seo`, doc.body.data.revision)).status).toBe(200);
  expect((await app().get(anon)).body.data.seo.picture).toBe(name);
  const staticPage = await draft(boss, `${page}/about`, { title: "परिचय", body: `<p>पाठ</p><img src="${url}" alt="तस्वीर">`, seo: { picture: name } });
  expect((await publish(boss, `${page}/about`, staticPage.body.data.revision)).status).toBe(200);
  await prisma.article.create({ data: { title: "खबर", slug: "story", isPublished: true, featuredImage: url, content: `<img src="${url}" alt="तस्वीर">` } });
  expect((await post(boss, `/api/admin/media/${name}/revoke`, { expectedVersion: 1 })).status).toBe(200);
  expect((await app().get(url)).status).toBe(404);
  expect((await app().get(url).set(boss.bearer)).status).toBe(404);
  expect(stream).toHaveBeenCalledTimes(1);
  expect((await app().get(anon)).body.data.seo.picture).toBeNull();
  expect((await app().get(`${anon}/pages/about`)).body.data).toMatchObject({ body: "<p>पाठ</p>", seo: { picture: null } });
  expect((await app().get(`${anon}/galleries/photos`)).body.data).toMatchObject({ cover: null, items: [] });
  const story = await app().get("/api/articles/story");
  expect(JSON.stringify(story.body)).not.toContain(url);
  expect(JSON.stringify((await app().get("/api/articles")).body)).not.toContain(url);
});

it("returns 404 for a picture used only by a binned story", async () => {
  const name = "11111111-1111-4111-8111-111111111111.webp";
  const url = `/api/media/${name}`;
  await prisma.mediaAsset.create({ data: { name, objectName: name } });
  await prisma.article.create({ data: {
    title: "कूड़ेदान की खबर", slug: "binned", isPublished: true, deletedAt: clock.now(), featuredImage: url,
  } });
  const stream = vi.spyOn(s3Client, "send").mockRejectedValue(new Error("Unexpected storage read"));
  expect((await app().get(url)).status).toBe(404);
  expect(stream).not.toHaveBeenCalled();
});

it("keeps another reporter's draft picture out of reach of upload-only staff", async () => {
  const owner = await signedIn();
  const reporter = await signedIn();
  await prisma.roleGrant.createMany({ data: [
    { userId: owner.user.id, roleKey: "contributor" },
    { userId: reporter.user.id, permission: "media.upload" },
  ] });
  const name = "22222222-2222-4222-8222-222222222222.webp";
  const url = `/api/media/${name}`;
  await prisma.mediaAsset.create({ data: { name, objectName: name } });
  const story = await post(owner, "/api/articles", { title: "निजी खबर", content: "पाठ", featuredImage: url });
  expect(story.status).toBe(201);
  const stream = vi.spyOn(s3Client, "send").mockImplementation(async () => ({
    Body: Readable.from(Buffer.from("fixture")), ContentLength: 7,
  }));
  const denied = await app().get(url).set(reporter.bearer);
  expect(denied.status).toBe(404);
  expect(stream).not.toHaveBeenCalled();
  const preview = await app().get(url).set(owner.bearer);
  expect(preview.status).toBe(200);
  expect(preview.headers["cache-control"]).toBe("private, no-store");
});

it("returns 404 to readers and staff when a live story's picture is revoked", async () => {
  const boss = await admin();
  const name = "33333333-3333-4333-8333-333333333333.webp";
  const url = `/api/media/${name}`;
  await prisma.mediaAsset.create({ data: { name, objectName: name } });
  await prisma.article.create({ data: {
    title: "छपी खबर", slug: "live-picture", publication: "LIVE", isPublished: true, featuredImage: url,
  } });
  const stream = vi.spyOn(s3Client, "send").mockImplementation(async () => ({
    Body: Readable.from(Buffer.from("fixture")), ContentLength: 7,
  }));
  expect((await app().get(url)).status).toBe(200);
  expect((await post(boss, `/api/admin/media/${name}/revoke`, { expectedVersion: 1 })).status).toBe(200);
  expect((await app().get(url)).status).toBe(404);
  expect((await app().get(url).set(boss.bearer)).status).toBe(404);
  expect(stream).toHaveBeenCalledTimes(1);
});

it("lists story titles in the media library only within the caller's story scope", async () => {
  const { who } = await siteEditor();
  const edition = await prisma.edition.create({ data: { title: "अपना अंक", slug: "allowed-edition" } });
  await prisma.roleGrant.create({ data: {
    userId: who.user.id, permission: "revision.view", scopeType: "EDITION", scopeId: String(edition.id),
  } });
  const name = "44444444-4444-4444-8444-444444444444.webp";
  const featuredImage = `/api/media/${name}`;
  await prisma.mediaAsset.create({ data: { name, objectName: name } });
  const visible = await prisma.article.create({ data: { title: "अपनी खबर", slug: "visible-draft", editionId: edition.id, featuredImage } });
  const hidden = await prisma.article.create({ data: { title: "दूसरे अंक की निजी खबर", slug: "hidden-draft", featuredImage } });
  expect((await app().get(`/api/admin/articles/${visible.id}`).set(who.bearer)).status).toBe(200);
  expect((await app().get(`/api/admin/articles/${hidden.id}`).set(who.bearer)).status).toBe(404);
  const list = await app().get("/api/admin/media").set(who.bearer);
  expect(list.status).toBe(200);
  expect(list.text).not.toContain(hidden.title);
  const usage = await app().get(`/api/admin/media/${name}/usage`).set(who.bearer);
  expect(usage.status).toBe(200);
  expect(usage.body.data).toMatchObject({
    stories: [{ id: visible.id, slug: visible.slug, title: visible.title }],
    hiddenStoryCount: 1,
  });
  expect(usage.text).not.toContain(hidden.title);
  expect(usage.text).not.toContain(hidden.slug);
});

it("keeps tags and captions in revision history, the hash, and restored and duplicate drafts", async () => {
  const boss = await admin();
  const tag = await prisma.tag.create({ data: { name: "खेल", slug: "sports-tag" } });
  const captionsAndTags = { imageCaption: "मैदान की तस्वीर", tagIds: [tag.id] };
  const created = await post(boss, "/api/articles", { title: "खेल की खबर", content: "पाठ", ...captionsAndTags });
  expect(created.status).toBe(201);
  const first = created.body.data;
  const path = `/api/articles/${first.id}`;
  const submitted = await post(boss, `${path}/submit`, { expectedVersion: first.version });
  expect(submitted.status).toBe(200);
  const edited = await put(boss, `${path}/draft`, { expectedVersion: submitted.body.data.version, tagIds: [] });
  expect(edited.status).toBe(200);
  expect(edited.body.data.contentHash).not.toBe(first.contentHash);
  const history = await app().get(`/api/admin/articles/${first.id}/revisions`).set(boss.bearer);
  expect(history.status).toBe(200);
  expect(history.body.data).toMatchObject([
    { ...captionsAndTags, tagIds: [] },
    { ...captionsAndTags, id: first.revisionId },
  ]);
  const restored = await post(boss, `${path}/restore-revision`, { expectedVersion: edited.body.data.version, revisionId: first.revisionId });
  expect(restored.status).toBe(200);
  expect(restored.body.data.contentHash).toBe(first.contentHash);
  const duplicate = await post(boss, `${path}/duplicate`, { expectedVersion: restored.body.data.version });
  expect(duplicate.status).toBe(200);
  const copy = duplicate.body.data;
  const draftCopy = await app().get(`/api/admin/articles/${copy.id}`).set(boss.bearer);
  expect(draftCopy.body.data.working).toMatchObject(captionsAndTags);
  const binned = await app().delete(`/api/articles/${copy.id}`).set(boss.bearer).send({ expectedVersion: copy.version });
  expect(binned.status).toBe(200);
  await prisma.article.update({ where: { id: copy.id }, data: { deletedAt: new Date(start.getTime() - 31 * 86_400_000) } });
  expect((await post(boss, `/api/articles/${copy.id}/purge`, {
    expectedVersion: binned.body.data.version, confirmation: copy.slug,
  })).status).toBe(200);
  expect(await prisma.$queryRaw`SELECT 1 FROM "_ArticleToTag" WHERE "A" = ${copy.id}`).toEqual([]);
});

it("allows only exact YouTube hosts and keeps video drafts out of public results", async () => {
  const boss = await admin();
  const path = `${main}/videos/test-video`;
  const video = { title: "वीडियो", state: "DRAFT", fileName: null, posterName: null, subtitlesName: null };
  for (const host of ["youtube.com.example.invalid", "youtube-nocookie.com.example.invalid", "youtu.be.example.invalid", "user@www.youtube.com", "www.youtube.com:444"]) {
    expect((await put(boss, path, { ...video, expectedVersion: 0, youtube: `https://${host}/watch?v=abcdefghijk` })).status).toBe(400);
  }
  expect((await put(boss, path, { ...video, expectedVersion: 0, youtube: "https://youtu.be/abcdefghijk" })).status).toBe(200);
  expect((await app().get(`${anon}/videos`)).body.data).toEqual([]);
  expect((await put(boss, path, { ...video, state: "PUBLISHED", expectedVersion: 1, youtube: "https://www.youtube-nocookie.com/embed/abcdefghijk" })).status).toBe(200);
  expect((await app().get(`${anon}/videos`)).body.data).toEqual([
    { slug: "test-video", title: video.title, youtubeId: "abcdefghijk", source: null, poster: null, subtitles: null },
  ]);
});

it("enforces the permission matrix, including denial on idempotent replay", async () => {
  const boss = await admin();
  const reader = await signedIn();
  const uploader = await signedIn();
  const scoped = await signedIn();
  const editor = await siteEditor();
  const path = `${desk}/notice`;
  await prisma.roleGrant.createMany({ data: [
    { userId: uploader.user.id, permission: "media.upload" },
    { userId: scoped.user.id, roleKey: "site_editor", scopeType: "REGION", scopeId: "1" },
  ] });
  expect(ROLES.site_editor.grants.map((row) => row.permission)).toEqual(["site.manage", "media.upload"]);
  expect((await app().get(path)).status).toBe(401);
  for (const who of [reader, uploader, scoped]) expect((await app().get(path).set(who.bearer)).status).toBe(403);
  for (const who of [boss, editor.who]) expect((await app().get(path).set(who.bearer)).status).toBe(200);
  const save = () => app().put(path).set(editor.who.bearer).set("Idempotency-Key", "site-editor-draft").send({ expectedVersion: 0, payload: notice("सूचना") });
  const result = await save();
  expect(result.status).toBe(200);
  expect((await save()).body).toEqual(result.body);
  await prisma.roleGrant.create({ data: { userId: editor.who.user.id, permission: "site.manage", effect: "DENY" } });
  expect((await save()).status).toBe(403);
  expect(await prisma.siteRevision.count()).toBe(1);
});

it("checks live menus, pages and stories against real routes without fetching outside links", async () => {
  const boss = await admin();
  const menuPath = `${desk}/menus`;
  const menuDraft = await draft(boss, menuPath, { groups: [{ label: "मुख्य", items: [
    { label: "खबर", href: "/articles/live" }, { label: "अधूरा पेज", href: "/pages/missing" },
    { label: "गैलरी", href: "/topics/photo-gallery" },
  ] }] });
  expect((await publish(boss, menuPath, menuDraft.body.data.revision)).status).toBe(200);
  await prisma.article.createMany({ data: [
    { title: "प्रकाशित", slug: "live", isPublished: true, content: '<a href="/articles/draft">खबर</a><a href="https://other.invalid/">बाहर</a>' },
    { title: "मसौदा", slug: "draft", content: '<a href="/bad-draft-link">मसौदा</a>' },
  ] });
  const pagePath = `${page}/about`;
  const authored = await draft(boss, pagePath, { title: "परिचय", body: '<p><a href="/gallery">गैलरी</a><a href="/topics/missing">विषय</a></p>', seo: {} });
  expect((await publish(boss, pagePath, authored.body.data.revision)).status).toBe(200);
  const external = vi.spyOn(globalThis, "fetch");
  expect((await post(boss, `${main}/links`, {})).status).toBe(202);
  await runSiteJobs("links-test");
  const response = await app().get(`${main}/links`).set(boss.bearer);
  expect(response.body.data.status).toBe("SUCCEEDED");
  expect(response.body.data.result.checked).toBe(6);
  expect(response.body.data.result.broken).toEqual(expect.arrayContaining([
    { source: "menus", href: "/pages/missing" },
    { source: "/articles/live", href: "/articles/draft" },
    { source: "/pages/about", href: "/topics/missing" },
  ]));
  expect(response.body.data.result.broken).toHaveLength(3);
  expect(external).not.toHaveBeenCalled();
});
