import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RevisionState } from "@/generated/prisma/client";
import { runDueJobs } from "@/jobs/runner";
import { clock } from "@/lib/clock";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

type Staff = Awaited<ReturnType<typeof admin>>;

const post = (who: Staff, url: string, body?: object) => app().post(url).set(who.bearer).send(body);
const put = (who: Staff, url: string, body: object) => app().put(url).set(who.bearer).send(body);

const TEXT = { title: "मोहल्ले में नया पुस्तकालय", content: "<p>आज उद्घाटन हुआ।</p>" };

async function story(who: Staff, body: object = {}) {
  const res = await post(who, "/api/articles", { ...TEXT, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: number; slug: string; version: number; revisionId: number; contentHash: string };
}

async function act(who: Staff, id: number, command: string, body: object = {}) {
  const res = await post(who, `/api/articles/${id}/${command}`, body);
  expect(res.status, `${command} ${JSON.stringify(res.body)}`).toBe(200);
  return res.body.data;
}

async function live(who: Staff, body: object = {}) {
  const created = await story(who, body);
  return { ...created, ...(await act(who, created.id, "publish-now")) };
}

const saveDraft = async (who: Staff, id: number, changes: object) => {
  const { version } = await prisma.article.findUniqueOrThrow({ where: { id } });
  return put(who, `/api/articles/${id}/draft`, { ...changes, expectedVersion: version });
};

const row = (id: number) => prisma.article.findUniqueOrThrow({ where: { id }, include: { workingRevision: true } });

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

/** Runs the job runner as it would run `hours` from now. */
async function runAt(hours: number) {
  const later = new Date(Date.now() + hours * 3_600_000);
  const spy = vi.spyOn(clock, "now").mockReturnValue(later);
  await runDueJobs();
  spy.mockRestore();
}

const png = () => sharp({ create: { width: 4, height: 4, channels: 3, background: "#c00" } }).png().toBuffer();
const image = async (who: Staff, bytes: Buffer) =>
  app().post("/api/upload/image").set(who.bearer).attach("file", bytes, { filename: "a.png", contentType: "image/png" });

/** A release-ready file with two pages, standing in for the upload and worker steps. */
async function printedIssue(publication: "UNRELEASED" | "LIVE") {
  const edition = await prisma.edition.create({ data: { title: "अंक", slug: "ank", publication } });
  const file = await prisma.editionFile.create({
    data: { editionId: edition.id, state: "READY", name: "a.pdf", size: 1, pageCount: 2 },
  });
  await prisma.editionPage.create({ data: { fileId: file.id, pageNumber: 1, state: "READY" } });
  await prisma.edition.update({ where: { id: edition.id }, data: { liveFileId: file.id } });
  return { edition, file };
}

describe("every state edge", () => {
  const COMMANDS = {
    submit: {},
    "request-changes": { reason: "x" },
    reject: { reason: "x" },
    approve: {},
    schedule: { publishAt: inHours(1), correctionNote: "x" },
    unschedule: {},
    release: { correctionNote: "x" },
    "publish-now": { correctionNote: "x" },
  };
  const LEGAL: Record<Exclude<RevisionState, "SUPERSEDED">, string[]> = {
    DRAFT: ["submit", "publish-now"],
    IN_REVIEW: ["request-changes", "reject", "approve", "publish-now"],
    CHANGES_REQUESTED: ["submit", "publish-now"],
    APPROVED: ["schedule", "release", "publish-now"],
    REJECTED: [],
    SCHEDULED: ["unschedule", "release", "publish-now"],
    RELEASED: [],
  };

  it.each(Object.keys(LEGAL) as (keyof typeof LEGAL)[])("allows only the legal commands from %s", async (state) => {
    const boss = await admin();
    for (const [command, body] of Object.entries(COMMANDS)) {
      const s = await story(boss);
      await prisma.articleRevision.update({ where: { id: s.revisionId }, data: { state } });
      if (state === "RELEASED") {
        await prisma.article.update({ where: { id: s.id }, data: { publication: "LIVE", liveRevisionId: s.revisionId } });
      }
      const extra = command === "release" ? { revisionId: s.revisionId, contentHash: s.contentHash } : {};
      const res = await post(boss, `/api/articles/${s.id}/${command}`, { ...body, ...extra });
      if (LEGAL[state].includes(command)) expect(res.status, `${command}: ${JSON.stringify(res.body)}`).toBe(200);
      else expect(res.body.error?.code, command).toBe("ILLEGAL_TRANSITION");
    }
  });

  it("withdraws only a live story, and never deletes one that was published", async () => {
    const boss = await admin();
    const s = await story(boss);
    const withdraw = () => post(boss, `/api/articles/${s.id}/withdraw`, { reason: "x" });
    expect((await withdraw()).body.error.code).toBe("ILLEGAL_TRANSITION");
    await act(boss, s.id, "publish-now");
    expect((await app().delete(`/api/articles/${s.id}`).set(boss.bearer)).body.error.code).toBe("BLOCKED");
    expect((await withdraw()).status).toBe(200);
    expect((await withdraw()).body.error.code).toBe("ILLEGAL_TRANSITION");
    expect((await app().delete(`/api/articles/${s.id}`).set(boss.bearer)).body.error.code).toBe("BLOCKED");
    const unread = await story(boss);
    expect((await app().delete(`/api/articles/${unread.id}`).set(boss.bearer)).status).toBe(200);
    expect(await prisma.article.count({ where: { deletedAt: null } })).toBe(1);
    expect((await row(unread.id)).deletedAt).toBeInstanceOf(Date);
  });
});

describe("who may do what", () => {
  it("allows each command by role and refuses the rest, including MFA pending", async () => {
    const boss = await admin();
    const viewer = await signedIn();
    const contributor = await signedIn();
    const desk = await signedIn();
    const publisher = await signedIn();
    for (const [who, roleKey] of [
      [contributor, "contributor"],
      [desk, "desk_editor"],
      [publisher, "publisher"],
    ] as const) {
      await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey } });
    }
    const pendingAdmin = await admin();
    await prisma.session.update({ where: { id: pendingAdmin.sessionId }, data: { mfaVerifiedAt: null } });

    const s = await story(boss);
    const commands = [
      (w: Staff) => saveDraft(w, s.id, { title: "x" }),
      (w: Staff) => put(w, `/api/articles/${s.id}`, { score: 1 }),
      (w: Staff) => put(w, `/api/articles/${s.id}/pages`, { links: [] }),
      (w: Staff) => post(w, `/api/articles/${s.id}/restore-revision`, { revisionId: s.revisionId }),
      (w: Staff) => post(w, `/api/articles/${s.id}/submit`),
      (w: Staff) => post(w, `/api/articles/${s.id}/request-changes`, { reason: "x" }),
      (w: Staff) => post(w, `/api/articles/${s.id}/reject`, { reason: "x" }),
      (w: Staff) => post(w, `/api/articles/${s.id}/approve`),
      (w: Staff) => post(w, `/api/articles/${s.id}/schedule`, { publishAt: inHours(1) }),
      (w: Staff) => post(w, `/api/articles/${s.id}/unschedule`),
      (w: Staff) => post(w, `/api/articles/${s.id}/release`, { revisionId: s.revisionId, contentHash: s.contentHash }),
      (w: Staff) => post(w, `/api/articles/${s.id}/publish-now`),
      (w: Staff) => post(w, `/api/articles/${s.id}/withdraw`, { reason: "x" }),
      (w: Staff) => app().delete(`/api/articles/${s.id}`).set(w.bearer),
    ];
    for (const [who, status] of [[viewer, 403], [contributor, 404], [desk, 404], [pendingAdmin, 403]] as const) {
      for (const [i, run] of commands.entries()) expect((await run(who)).status, `command ${i}`).toBe(status);
    }
    for (const run of commands) expect((await run({ ...boss, bearer: {} as Staff["bearer"] })).status).toBe(401);
    for (const url of ["/api/admin/articles", `/api/admin/articles/${s.id}`, `/api/admin/articles/${s.id}/revisions`]) {
      for (const who of [viewer, pendingAdmin]) expect((await app().get(url).set(who.bearer)).status, url).toBe(403);
      expect((await app().get(url)).status, url).toBe(401);
    }
    expect((await post(viewer, "/api/articles", TEXT)).status).toBe(403);
    expect((await post(publisher, "/api/articles", TEXT)).status).toBe(403);
    expect((await image(viewer, await png())).status).toBe(403);

    // A contributor writes and submits their own story, and goes no further.
    const own = await story(contributor);
    const url = `/api/articles/${own.id}`;
    expect((await saveDraft(contributor, own.id, { excerpt: "सार" })).status).toBe(200);
    for (const [command, body] of [["approve", {}], ["publish-now", {}], ["withdraw", { reason: "x" }]] as const) {
      expect((await post(contributor, `${url}/${command}`, body)).status, command).toBe(403);
    }
    expect((await put(contributor, url, { score: 9 })).status).toBe(403);
    await act(contributor, own.id, "submit");
    // With the desk now: the author can no longer change it.
    expect((await saveDraft(contributor, own.id, { excerpt: "बदलाव" })).status).toBe(403);
    const queue = await app().get("/api/admin/articles").set(contributor.bearer);
    expect(queue.body.data.map((a: any) => a.id)).toEqual([own.id]);

    // A publisher reviews and releases any story, and cannot rewrite it.
    expect((await saveDraft(publisher, own.id, { excerpt: "x" })).status).toBe(403);
    await act(publisher, own.id, "approve");
    await act(publisher, own.id, "publish-now");
    await act(publisher, own.id, "withdraw", { reason: "x" });
    const detail = (await app().get(`/api/admin/articles/${own.id}`).set(publisher.bearer)).body.data;
    expect(detail.allowedActions).toContain("publication.publish");
    expect(detail.allowedActions).not.toContain("draft.edit");
  });
});

describe("editing and releasing", () => {
  it("keeps the public copy unchanged until a correction is released", async () => {
    const boss = await admin();
    const s = await live(boss);
    const read = async () => (await app().get(`/api/articles/${encodeURIComponent(s.slug)}`)).body.data;

    expect((await saveDraft(boss, s.id, { title: "सुधरा शीर्षक" })).status).toBe(200);
    expect((await read()).title).toBe(TEXT.title);
    expect((await app().get("/api/articles")).body.data[0].title).toBe(TEXT.title);
    const admin_ = (await app().get(`/api/admin/articles/${s.id}`).set(boss.bearer)).body.data;
    expect([admin_.working.title, admin_.live.title, admin_.working.state]).toEqual(["सुधरा शीर्षक", TEXT.title, "DRAFT"]);

    expect((await post(boss, `/api/articles/${s.id}/publish-now`)).body.error.code).toBe("VALIDATION");
    await act(boss, s.id, "publish-now", { correctionNote: "शीर्षक सुधारा" });
    expect(await read()).toMatchObject({ title: "सुधरा शीर्षक", slug: s.slug, correctionNote: "शीर्षक सुधारा" });
    const revisions = (await app().get(`/api/admin/articles/${s.id}/revisions`).set(boss.bearer)).body.data;
    expect(revisions.map((r: any) => r.state)).toEqual(["RELEASED", "SUPERSEDED"]);
    expect(await read()).not.toHaveProperty("searchText");
    expect(await read()).not.toHaveProperty("workingRevisionId");

    await act(boss, s.id, "restore-revision", { revisionId: s.revisionId });
    expect((await row(s.id)).workingRevision).toMatchObject({ number: 3, state: "DRAFT", title: TEXT.title });
  });

  it("changes nothing when publish-now is blocked", async () => {
    const boss = await admin();
    const s = await story(boss, { featuredImage: "https://example.invalid/a.jpg" });
    const before = await row(s.id);
    const audits = await prisma.auditEvent.count();

    const res = await post(boss, `/api/articles/${s.id}/publish-now`);
    expect(res.body.error).toMatchObject({ code: "BLOCKED", details: [{ code: "MISSING_ALT", messageHi: expect.any(String) }] });
    expect(await row(s.id)).toEqual(before);
    expect(await prisma.auditEvent.count()).toBe(audits);
    expect((await app().get("/api/articles")).body.data).toEqual([]);
  });

  it("refuses a stale version and releases once however often it is asked", async () => {
    const boss = await admin();
    const s = await story(boss);
    await saveDraft(boss, s.id, { excerpt: "सार" });
    const stale = await put(boss, `/api/articles/${s.id}/draft`, { title: "x", expectedVersion: s.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: "CONFLICT", details: { currentVersion: s.version + 1 } });

    const releases = (id: number) => prisma.auditEvent.count({ where: { action: "article.release", resourceId: String(id) } });
    const approved = async () => {
      const made = await story(boss);
      await act(boss, made.id, "submit");
      const data = await act(boss, made.id, "approve");
      return { id: made.id, body: { revisionId: data.revisionId, contentHash: data.contentHash } };
    };

    const concurrent = await approved();
    const results = await Promise.all([1, 2].map(() => post(boss, `/api/articles/${concurrent.id}/release`, concurrent.body)));
    expect(results.map((r) => r.status).sort()).not.toEqual([200, 200]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await releases(concurrent.id)).toBe(1);

    const repeated = await approved();
    const send = () =>
      post(boss, `/api/articles/${repeated.id}/release`, repeated.body).set("Idempotency-Key", "story-release");
    const [first, second] = [await send(), await send()];
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await releases(repeated.id)).toBe(1);

    const other = await approved();
    const wrong = await post(boss, `/api/articles/${other.id}/release`, { ...other.body, contentHash: "0".repeat(64) });
    expect(wrong.body.error.code).toBe("CONFLICT");
  });

  it("strips scripts from the body and keeps Hindi slugs distinct", async () => {
    const boss = await admin();
    const first = await story(boss, { content: '<p onclick="x()">पाठ</p><script>alert(1)</script><a href="javascript:x()">क</a>' });
    const second = await story(boss);
    expect((await row(first.id)).content).toBe('<p>पाठ</p><a rel="noopener noreferrer nofollow">क</a>');
    expect(first.slug).toBe("मोहल्ले-में-नया-पुस्तकालय");
    expect(second.slug).toMatch(/^मोहल्ले-में-नया-पुस्तकालय-/);
    await saveDraft(boss, first.id, { title: "दूसरा शीर्षक" });
    expect((await row(first.id)).slug).toBe(first.slug);
  });
});

describe("scheduled release", () => {
  const scheduled = async (who: Staff, by: Staff = who) => {
    const s = await story(who);
    await act(who, s.id, "submit");
    await act(who, s.id, "approve");
    await act(by, s.id, "schedule", { publishAt: inHours(2) });
    return s;
  };

  it("releases at the set time and not before, unless unscheduled", async () => {
    const boss = await admin();
    const s = await scheduled(boss);
    const cancelled = await scheduled(boss);
    await act(boss, cancelled.id, "unschedule");
    expect((await row(cancelled.id)).workingRevision?.state).toBe("APPROVED");
    await runAt(1);
    expect((await row(s.id)).publication).toBe("UNRELEASED");
    await runAt(3);
    expect((await row(s.id)).publication).toBe("LIVE");
    expect((await row(cancelled.id)).publication).toBe("UNRELEASED");
    expect(await prisma.auditEvent.count({ where: { action: "article.release", resourceId: String(s.id), actorId: null } })).toBe(1);
  });

  it("blocks execution when only the requester's scheduling grant was revoked", async () => {
    const boss = await admin();
    const publisher = await signedIn();
    const grant = await prisma.roleGrant.create({ data: { userId: publisher.user.id, permission: "publication.schedule" } });
    await prisma.roleGrant.create({ data: { userId: publisher.user.id, permission: "publication.publish" } });
    await prisma.roleGrant.create({ data: { userId: publisher.user.id, permission: "revision.view" } });
    const item = await scheduled(boss, publisher);
    await prisma.roleGrant.update({ where: { id: grant.id }, data: { revokedAt: clock.now() } });
    await runAt(3);
    expect(await row(item.id)).toMatchObject({ publication: "UNRELEASED", workingRevision: { state: "APPROVED" } });
    expect(await prisma.job.findFirst({ where: { type: "article.release" } })).toMatchObject({ status: "CANCELLED" });
    expect(await prisma.outboxEvent.count({
      where: { type: "article.schedule.blocked", aggregateId: String(item.id) },
    })).toBe(1);
  });

  it("checks permission, text and blockers again when the time comes", async () => {
    const boss = await admin();
    const publisher = await signedIn();
    const grant = await prisma.roleGrant.create({ data: { userId: publisher.user.id, roleKey: "publisher" } });
    const revoked = await scheduled(boss, publisher);
    const tampered = await scheduled(boss);
    await prisma.articleRevision.update({ where: { id: tampered.revisionId }, data: { content: "<p>बदला हुआ</p>" } });
    const blocked = await scheduled(boss);
    const { file } = await printedIssue("LIVE");
    await prisma.articlePageLink.create({ data: { articleId: blocked.id, editionFileId: file.id, pageNumber: 1, verified: false } });
    await prisma.roleGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date() } });

    await runAt(3);
    for (const [s, reason] of [[revoked, /may no longer/], [tampered, /changed after approval/], [blocked, /page links/]] as const) {
      const after = await row(s.id);
      expect(after.publication).toBe("UNRELEASED");
      expect(after.workingRevision).toMatchObject({ state: "APPROVED", scheduledFor: null });
      expect(after.workingRevision!.reviewReason).toMatch(reason);
    }
  });

  it("blocks a scheduled release when an attached image's rights expire", async () => {
    const boss = await admin();
    const name = `${randomUUID()}.webp`;
    const featuredImage = `/api/media/${name}`;
    await prisma.mediaAsset.create({ data: { name, objectName: name, rightsExpiresAt: new Date(inHours(2)) } });
    const s = await story(boss, { featuredImage, imageAlt: "पुस्तकालय" });
    await act(boss, s.id, "submit");
    await act(boss, s.id, "approve");
    await act(boss, s.id, "schedule", { publishAt: inHours(1) });
    await runAt(3);
    expect(await row(s.id)).toMatchObject({ publication: "UNRELEASED", workingRevision: { state: "APPROVED" } });
  });
});

it("hides a private issue and its pages from a story editor outside the issue scope", async () => {
  const boss = await admin();
  const editor = await signedIn();
  const category = await prisma.category.create({ data: { name: "परीक्षण विषय", slug: "scoped-page-test" } });
  await prisma.roleGrant.createMany({ data: [
    { userId: editor.user.id, permission: "draft.create" },
    { userId: editor.user.id, permission: "article.classify" },
    { userId: editor.user.id, permission: "revision.view", scopeType: "CATEGORY", scopeId: String(category.id) },
  ] });
  const hidden = await printedIssue("UNRELEASED");
  const s = await story(boss, { categoryIds: [category.id] });
  const link = () => put(editor, `/api/articles/${s.id}/pages`, {
    expectedVersion: s.version, links: [{ editionFileId: hidden.file.id, pageNumber: 1 }],
  });
  expect((await link()).status).toBe(404);
  expect((await post(editor, "/api/articles", { ...TEXT, editionId: hidden.edition.id })).status).toBe(404);
  await prisma.roleGrant.create({ data: {
    userId: editor.user.id, permission: "file.manage", scopeType: "EDITION", scopeId: String(hidden.edition.id),
  } });
  expect((await link()).status).toBe(200);
});

describe("what readers can reach", () => {
  it("shows nothing of a draft or withdrawn story on any route", async () => {
    const boss = await admin();
    const viewer = await signedIn();
    const region = await prisma.region.create({ data: { name: "r", slug: "r" } });
    const { edition } = await printedIssue("LIVE");
    const uploaded = (await image(boss, await png())).body.url as string;
    const s = await story(boss, {
      regionIds: [region.id],
      editionId: edition.id,
      featuredImage: uploaded,
      imageAlt: "तस्वीर",
    });
    const everywhere = async (headers: Record<string, string>) => {
      const urls = ["/api/articles", "/api/articles?includeUnpublished=true", `/api/editions/${edition.slug}`, "/api/regions", "/api/regions/r", "/api/categories", "/api/communities"];
      const bodies = await Promise.all(urls.map(async (url) => (await app().get(url).set(headers)).text));
      return bodies.join();
    };
    const hidden = async (status: number) => {
      for (const headers of [{}, viewer.bearer]) {
        expect(await everywhere(headers)).not.toContain(s.slug);
        const direct = await app().get(`/api/articles/${encodeURIComponent(s.slug)}`).set(headers);
        expect(direct.status).toBe(status);
        expect(direct.text).not.toContain(TEXT.title);
        expect((await app().get(uploaded).set(headers)).status).toBe(404);
        expect((await app().get(uploaded).set({ ...headers, Range: "bytes=0-3" })).status).toBe(404);
        expect((await app().head(uploaded).set({ ...headers, "If-None-Match": "*" })).status).toBe(404);
      }
    };

    await hidden(404);
    await act(boss, s.id, "publish-now");
    expect(await everywhere({})).toContain(s.slug);
    expect((await app().get(uploaded)).status).toBe(200);
    await act(boss, s.id, "withdraw", { reason: "x" });
    await hidden(410);
  });

  it("links to printed pages only while that issue and file are live", async () => {
    const boss = await admin();
    const { edition, file } = await printedIssue("UNRELEASED");
    const s = await live(boss);
    const link = (pageNumber: number) =>
      put(boss, `/api/articles/${s.id}/pages`, { links: [{ editionFileId: file.id, pageNumber, regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] }] });
    expect((await link(2)).status).toBe(400);
    expect((await link(1)).status).toBe(200);
    const pages = async () => (await app().get(`/api/articles/${encodeURIComponent(s.slug)}`)).body.data.pages;
    expect(await pages()).toEqual([]);
    await prisma.edition.update({ where: { id: edition.id }, data: { publication: "LIVE" } });
    expect(await pages()).toEqual([{ editionSlug: "ank", editionTitle: "अंक", pageNumber: 1, regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] }]);
    await prisma.edition.update({ where: { id: edition.id }, data: { liveFileId: null } });
    expect(await pages()).toEqual([]);
  });

  it("gives readers the released picture description and credit, not a draft's", async () => {
    const boss = await admin();
    const { edition } = await printedIssue("LIVE");
    const featuredImage = (await image(boss, await png())).body.url as string;
    const released = { imageAlt: "जारी विवरण", imageCredit: "जारी श्रेय" };
    const s = await live(boss, { editionId: edition.id, featuredImage, ...released });
    const reader = async () => {
      const get = async (url: string) => (await app().get(url)).body.data;
      return [
        await get(`/api/articles/${encodeURIComponent(s.slug)}`),
        (await get("/api/articles"))[0],
        (await get(`/api/editions/${edition.slug}`)).articles[0],
      ].map(({ imageAlt, imageCredit }) => ({ imageAlt, imageCredit }));
    };
    expect(await reader()).toEqual([released, released, released]);

    const draft = { imageAlt: "नया विवरण", imageCredit: "नया श्रेय" };
    expect((await saveDraft(boss, s.id, draft)).status).toBe(200);
    expect((await row(s.id)).workingRevision).toMatchObject(draft);
    expect(await reader()).toEqual([released, released, released]);
  });

  it("re-encodes pictures and refuses anything else", async () => {
    const boss = await admin();
    const tagged = await sharp(await png()).withExif({ IFD0: { Copyright: "secret-place" } }).jpeg().toBuffer();
    const res = await image(boss, tagged);
    expect(res.status).toBe(201);
    const stored = await app().get(res.body.url).set(boss.bearer);
    const meta = await sharp(stored.body).metadata();
    expect([meta.format, meta.exif]).toEqual(["webp", undefined]);
    for (const bad of [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), Buffer.from("invented")]) {
      expect((await image(boss, bad)).body.error.code).toBe("VALIDATION");
    }
  });
});
