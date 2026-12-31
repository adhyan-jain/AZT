import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDueJobs } from "@/jobs/runner";
import { s3Bucket, s3Client } from "@/lib/s3";
import { blockers } from "@/modules/stories/model";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

type Staff = Awaited<ReturnType<typeof admin>>;

const get = (who: Staff, url: string) => app().get(`/api${url}`).set(who.bearer);
const post = (who: Staff, url: string, body?: object) => app().post(`/api${url}`).set(who.bearer).send(body);
const patch = (who: Staff, url: string, body: object) => app().patch(`/api${url}`).set(who.bearer).send(body);

async function operator(preset = "production_operator") {
  const who = await signedIn();
  await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey: preset } });
  return who;
}

async function file(owner: Staff, pages = 2, state: "READY" | "CHECKING" = "READY") {
  const edition = await prisma.edition.create({
    data: { title: "नमूना अंक", slug: `ank-${owner.user.id}-${Math.random().toString(36).slice(2)}`, createdById: owner.user.id },
  });
  return prisma.editionFile.create({
    data: { editionId: edition.id, name: "sample.pdf", size: 100, state, pageCount: pages, createdById: owner.user.id },
  });
}

type Block = { role?: "HEADLINE" | "DECK" | "BYLINE" | "BODY" | "CAPTION" | "IMAGE"; text?: string; page?: number; bbox?: number[] };
type Item = {
  state?: "NEEDS_REVIEW" | "VERIFIED" | "EXCLUDED";
  kind?: "STORY" | "AD" | "NOTICE" | "UNCERTAIN";
  title?: string;
  byline?: string;
  flags?: object[];
  blocks?: Block[];
};

/** Stands in for the worker: a run that has been read and assembled. */
async function assembled(owner: Staff, items: Item[], state: "REVIEW_READY" | "PARTIAL" = "REVIEW_READY", existingFile?: Awaited<ReturnType<typeof file>>) {
  const source = existingFile ?? await file(owner);
  const run = await prisma.importRun.create({
    data: {
      editionFileId: source.id,
      state,
      pages: { createMany: { data: [1, 2].map((pageNumber) => ({ pageNumber, state: "DONE" as const })) } },
    },
  });
  const made = [];
  for (const [order, { blocks = [{ text: "पाठ" }], flags = [], ...item }] of items.entries()) {
    made.push(
      await prisma.candidate.create({
        data: {
          ...item,
          runId: run.id,
          order,
          flags,
          blocks: {
            createMany: {
              data: blocks.map((b, i) => ({
                role: b.role ?? "BODY",
                text: b.text ?? "",
                pageNumber: b.page ?? 1,
                bbox: b.bbox ?? [0.1, 0.2, 0.5, 0.6],
                order: i,
              })),
            },
          },
        },
        include: { blocks: { orderBy: { order: "asc" } } },
      }),
    );
  }
  return { run, file: source, items: made };
}

const jobs = () => prisma.job.findMany({ where: { type: { startsWith: "import." } }, orderBy: { dedupeKey: "asc" } });
const runState = async (id: number) => (await prisma.importRun.findUniqueOrThrow({ where: { id } })).state;
const actions = async (resourceType: string, resourceId: number) =>
  (await prisma.auditEvent.findMany({ where: { resourceType, resourceId: String(resourceId) }, orderBy: { id: "asc" } })).map(
    (a) => a.action,
  );

it("links a second extraction of the same story and keeps matching text on another page separate", async () => {
  const who = await operator();
  const original: Item = { title: "खेल दिवस", kind: "STORY", state: "VERIFIED", blocks: [{ text: "बच्चों की दौड़" }] };
  const first = await assembled(who, [original]);
  const second = await assembled(who, [
    { ...original, title: " खेल  दिवस ", blocks: [{ text: "बच्चों की  दौड़" }] },
    { ...original, blocks: [{ text: "बच्चों की दौड़", page: 2 }] },
  ], "REVIEW_READY", first.file);
  const draft = (runId: number, candidateIds: number[]) => post(who, `/imports/${runId}/drafts`, { candidateIds });
  const made = await draft(first.run.id, [first.items[0].id]);
  expect(made.status).toBe(200);
  const firstDraft = made.body.data.drafts[0];
  const rerun = await draft(second.run.id, second.items.map((item) => item.id));
  expect(rerun.status).toBe(200);
  expect(rerun.body.data.drafts).toMatchObject([
    { candidateId: second.items[0].id, articleId: firstDraft.articleId, slug: firstDraft.slug, created: false },
    { candidateId: second.items[1].id, created: true },
  ]);
  expect((await get(who, `/imports/${second.run.id}`)).body.data.candidates[0])
    .toMatchObject({ state: "LINKED", articleId: firstDraft.articleId });
  expect(await prisma.article.count()).toBe(2);
});

it("retains hand-entered title and byline on the first split part", async () => {
  const who = await operator();
  const { items: [item] } = await assembled(who, [{ kind: "STORY", blocks: [
    { role: "HEADLINE", text: "पहली खबर" }, { role: "BYLINE", text: "पहले लेखक" }, { text: "पहला पाठ" },
    { role: "HEADLINE", text: "दूसरी खबर" }, { role: "BYLINE", text: "दूसरे लेखक" }, { text: "दूसरा पाठ" },
  ] }]);
  const url = `/candidates/${item.id}`;
  expect((await patch(who, url, { expectedVersion: 1, title: "सही शीर्षक", byline: "सही लेखक" })).status).toBe(200);
  const split = await post(who, `${url}/split`, { expectedVersion: 2, blockIds: item.blocks.slice(3).map((block) => block.id) });
  expect(split.status).toBe(200);
  expect(split.body.data).toMatchObject([
    { title: "सही शीर्षक", byline: "सही लेखक" },
    { title: "दूसरी खबर", byline: "दूसरे लेखक" },
  ]);
});

describe("extraction runs", () => {
  it("starts one run per ready file, with one job per page, for those allowed", async () => {
    const owner = await operator();
    const source = await file(owner);
    const url = `/edition-files/${source.id}/imports`;

    expect((await app().post(`/api${url}`)).status).toBe(401);
    expect((await post(await signedIn(), url)).status).toBe(403);
    expect((await post(await operator(), url)).status).toBe(404); // someone else's issue
    const pending = await admin();
    await prisma.session.update({ where: { id: pending.sessionId }, data: { mfaVerifiedAt: null } });
    expect((await post(pending, url)).status).toBe(403);
    expect(await jobs()).toEqual([]);

    const res = await post(owner, url);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const runId = res.body.data.id;
    expect(res.body.data.state).toBe("QUEUED");
    expect((await jobs()).map((j) => [j.type, j.dedupeKey, j.payload, j.status])).toEqual(
      [1, 2].map((n) => ["import.page", `import.page:${runId}:${n}`, { runId, pageNumber: n }, "QUEUED"]),
    );
    expect(await prisma.importPage.count({ where: { runId, state: "PENDING" } })).toBe(2);
    expect(await actions("ImportRun", runId)).toEqual(["import.run.create"]);

    const second = await post(owner, url);
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({ code: "CONFLICT", details: { runId } });

    const unready = await file(owner, 2, "CHECKING");
    expect((await post(owner, `/edition-files/${unready.id}/imports`)).body.error.code).toBe("BLOCKED");

    const list = await get(owner, url);
    expect(list.body.data).toMatchObject([{ id: runId, state: "QUEUED", pageCount: 2, pagesDone: 0, failedPages: [] }]);
    expect((await get(await operator(), url)).status).toBe(404);
  });

  it("cancels an open run and its waiting jobs, and nothing finished", async () => {
    const owner = await operator();
    const source = await file(owner);
    const runId = (await post(owner, `/edition-files/${source.id}/imports`)).body.data.id;
    expect((await post(await operator(), `/imports/${runId}/cancel`)).status).toBe(404);

    expect((await post(owner, `/imports/${runId}/cancel`)).body.data.state).toBe("CANCELLED");
    expect((await jobs()).map((j) => j.status)).toEqual(["CANCELLED", "CANCELLED"]);
    expect((await post(owner, `/imports/${runId}/cancel`)).body.error.code).toBe("ILLEGAL_TRANSITION");
    expect((await post(owner, `/imports/${runId}/retry`)).body.error.code).toBe("ILLEGAL_TRANSITION");
    expect((await post(owner, `/edition-files/${source.id}/imports`)).status).toBe(201);

    const done = await assembled(owner, []);
    expect((await post(owner, `/imports/${done.run.id}/cancel`)).body.error.code).toBe("ILLEGAL_TRANSITION");
  });

  it("retries only the failed pages", async () => {
    const owner = await operator();
    const source = await file(owner, 3);
    const runId = (await post(owner, `/edition-files/${source.id}/imports`)).body.data.id;
    await prisma.job.updateMany({ data: { status: "SUCCEEDED", attempts: 2 } });
    await prisma.importPage.updateMany({ where: { runId }, data: { state: "DONE" } });
    await prisma.importPage.updateMany({ where: { runId, pageNumber: 2 }, data: { state: "FAILED", error: "OCR" } });
    await prisma.importRun.update({ where: { id: runId }, data: { state: "PARTIAL" } });

    const res = await post(owner, `/imports/${runId}/retry`);
    expect(res.body.data, JSON.stringify(res.body)).toEqual({ id: runId, state: "RUNNING", pages: [2] });
    expect((await jobs()).map((j) => [j.status, j.attempts])).toEqual([
      ["SUCCEEDED", 2],
      ["QUEUED", 0],
      ["SUCCEEDED", 2],
    ]);
    const page = await prisma.importPage.findFirstOrThrow({ where: { runId, pageNumber: 2 } });
    expect([page.state, page.error]).toEqual(["PENDING", null]);
    expect(await actions("ImportRun", runId)).toContain("import.run.retry");
  });

  it("closes pages and runs whose jobs died", async () => {
    const owner = await operator();
    const source = await file(owner);
    const runId = (await post(owner, `/edition-files/${source.id}/imports`)).body.data.id;
    await prisma.job.updateMany({ where: { dedupeKey: `import.page:${runId}:1` }, data: { status: "DEAD" } });
    await runDueJobs();
    expect(await runState(runId)).toBe("RUNNING");
    expect((await prisma.importPage.findFirstOrThrow({ where: { runId, pageNumber: 1 } })).state).toBe("FAILED");
    expect((await jobs()).some((j) => j.type === "import.assemble")).toBe(false);

    await prisma.job.updateMany({ where: { dedupeKey: `import.page:${runId}:2` }, data: { status: "DEAD" } });
    await runDueJobs();
    const assemble = (await jobs()).find((j) => j.type === "import.assemble")!;
    expect(assemble).toMatchObject({ dedupeKey: `import.assemble:${runId}`, payload: { runId }, status: "QUEUED" });

    await prisma.job.update({ where: { id: assemble.id }, data: { status: "DEAD" } });
    await runDueJobs();
    expect(await runState(runId)).toBe("FAILED");

    const res = await post(owner, `/imports/${runId}/retry`);
    expect(res.body.data, JSON.stringify(res.body)).toEqual({ id: runId, state: "QUEUED", pages: [1, 2] });
    await runDueJobs();
    expect(await runState(runId)).toBe("QUEUED");
  });
});

describe("the proof desk", () => {
  const items: Item[] = [
    { kind: "STORY", title: "पहली खबर", blocks: [{ text: "एक" }, { text: "दो", page: 2 }] },
    { kind: "UNCERTAIN" },
    { kind: "AD", state: "EXCLUDED", flags: [{ code: "AD", message: "An advertisement", messageHi: "विज्ञापन" }] },
    { kind: "STORY", state: "VERIFIED" },
  ];

  it("shows a run and a page with their blocks and counts", async () => {
    const owner = await operator();
    const { run, file: source, items: made } = await assembled(owner, items);

    const res = await get(owner, `/imports/${run.id}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.body.data.counts).toEqual({
      total: 4,
      needsReview: 2,
      unresolved: 1,
      ads: 1,
      verified: 1,
      excluded: 1,
      drafted: 0,
    });
    expect(res.body.data.candidates[0]).toMatchObject({ id: made[0].id, version: 1, pages: [1, 2], sourceIds: [] });

    const page = await get(owner, `/imports/${run.id}/pages/2`);
    expect(page.body.data.image.preview).toBe(`/edition-files/${source.id}/pages/2/preview`);
    expect(page.body.data.candidates.map((c: { id: number }) => c.id)).toEqual([made[0].id]);
    expect(page.body.data.candidates[0].blocks).toHaveLength(2);
    expect((await get(owner, `/imports/${run.id}/pages/9`)).status).toBe(404);
    expect((await get(await operator(), `/imports/${run.id}`)).status).toBe(404);
    expect((await get(await operator("publisher"), `/imports/${run.id}/pages/1`)).status).toBe(403);
  });

  it("edits, verifies, excludes and reopens with version and state checks", async () => {
    const owner = await operator();
    const { items: made } = await assembled(owner, items);
    const [story] = made;
    const url = `/candidates/${story.id}`;
    const block = story.blocks[0].id;

    expect((await patch(await operator(), url, { expectedVersion: 1, title: "x" })).status).toBe(404);
    expect((await patch(owner, url, { title: "x" })).status).toBe(400);
    const other = made[1].blocks[0].id;
    expect((await patch(owner, url, { expectedVersion: 1, blocks: [{ id: other, text: "x" }] })).status).toBe(400);

    const edited = await patch(owner, url, {
      expectedVersion: 1,
      title: "नया शीर्षक",
      byline: "  ",
      blocks: [{ id: block, text: "सुधरा पाठ" }],
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect(edited.body.data).toMatchObject({ title: "नया शीर्षक", byline: null, version: 2 });
    expect(edited.body.data.touchedAt).not.toBeNull();
    expect(edited.body.data.blocks[0]).toMatchObject({ text: "सुधरा पाठ", source: "MANUAL" });

    const stale = await patch(owner, url, { expectedVersion: 1, title: "पुराना" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details).toEqual({ currentVersion: 2 });
    expect((await post(owner, `${url}/verify`, { expectedVersion: 1 })).status).toBe(409);
    const log = await prisma.auditEvent.findMany({ where: { resourceType: "Candidate", resourceId: String(story.id) } });
    expect(log.map((a) => a.action)).toEqual(["candidate.update"]);
    expect(JSON.stringify(log[0].diff)).not.toContain("सुधरा");

    expect((await post(owner, `${url}/reopen`, { expectedVersion: 2, reason: "x" })).body.error.code).toBe(
      "ILLEGAL_TRANSITION",
    );
    expect((await post(owner, `${url}/verify`, { expectedVersion: 2 })).body.data).toMatchObject({ state: "VERIFIED", version: 3 });
    expect((await patch(owner, url, { expectedVersion: 3, title: "x" })).body.error.code).toBe("ILLEGAL_TRANSITION");
    expect((await post(owner, `${url}/exclude`, { expectedVersion: 3 })).status).toBe(400);
    const excluded = await post(owner, `${url}/exclude`, { expectedVersion: 3, reason: "दोहराव" });
    expect(excluded.body.data).toMatchObject({ state: "EXCLUDED", flags: [{ code: "EXCLUDED_BY_STAFF", message: "दोहराव" }] });
    expect((await post(owner, `${url}/verify`, { expectedVersion: 4 })).body.error.code).toBe("ILLEGAL_TRANSITION");
    const reopened = await post(owner, `${url}/reopen`, { expectedVersion: 4, reason: "गलती" });
    expect(reopened.body.data).toMatchObject({ state: "NEEDS_REVIEW", flags: [], version: 5 });
    expect(await actions("Candidate", story.id)).toEqual([
      "candidate.update",
      "candidate.verify",
      "candidate.exclude",
      "candidate.reopen",
    ]);
  });

  it("splits and merges, keeping the originals", async () => {
    const owner = await operator();
    const { run, items: made } = await assembled(owner, [
      {
        kind: "STORY",
        title: "पहली",
        blocks: [{ role: "HEADLINE", text: "पहली" }, { text: "क" }, { role: "HEADLINE", text: "दूसरी" }, { text: "ख" }],
      },
    ]);
    const [original] = made;
    const ids = original.blocks.map((b) => b.id);
    const url = `/candidates/${original.id}`;
    expect((await post(owner, `${url}/split`, { expectedVersion: 1, blockIds: ids })).status).toBe(400);
    expect((await post(owner, `${url}/split`, { expectedVersion: 2, blockIds: ids.slice(2) })).status).toBe(409);

    const split = await post(owner, `${url}/split`, { expectedVersion: 1, blockIds: ids.slice(2) });
    expect(split.status, JSON.stringify(split.body)).toBe(200);
    const [rest, part] = split.body.data;
    expect([rest.title, part.title]).toEqual(["पहली", "दूसरी"]);
    expect([rest.sourceIds, part.sourceIds]).toEqual([[original.id], [original.id]]);
    expect(part.blocks.map((b: { text: string }) => b.text)).toEqual(["दूसरी", "ख"]);
    const kept = await prisma.candidate.findUniqueOrThrow({ where: { id: original.id }, include: { blocks: true } });
    expect([kept.state, kept.blocks.length, !!kept.touchedAt]).toEqual(["SPLIT", 4, true]);
    expect((await post(owner, `${url}/verify`, { expectedVersion: 2 })).body.error.code).toBe("ILLEGAL_TRANSITION");

    const pair = [part, rest].map((c) => ({ id: c.id, expectedVersion: c.version }));
    expect((await post(owner, "/candidates/merge", { candidates: [pair[0], pair[0]] })).status).toBe(400);
    const stale = { candidates: [pair[0], { ...pair[1], expectedVersion: 9 }] };
    expect((await post(owner, "/candidates/merge", stale)).status).toBe(409);
    const merged = await post(owner, "/candidates/merge", { candidates: pair });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect(merged.body.data.blocks.map((b: { text: string }) => b.text)).toEqual(["दूसरी", "ख", "पहली", "क"]);
    expect(merged.body.data).toMatchObject({ state: "NEEDS_REVIEW", kind: "STORY", title: "दूसरी", sourceIds: [part.id, rest.id] });
    expect(await prisma.candidate.count({ where: { runId: run.id, state: "MERGED" } })).toBe(2);
    expect((await get(owner, `/imports/${run.id}`)).body.data.counts.total).toBe(1);
    expect(await actions("Candidate", original.id)).toEqual(["candidate.split"]);
  });

  it("refuses changes to a cancelled run", async () => {
    const owner = await operator();
    const { run, items: made } = await assembled(owner, [{ kind: "STORY" }], "PARTIAL");
    expect((await post(owner, `/imports/${run.id}/cancel`)).status).toBe(200);
    const res = await post(owner, `/candidates/${made[0].id}/verify`, { expectedVersion: 1 });
    expect(res.body.error.code).toBe("BLOCKED");
  });

  it("makes drafts once, from verified stories only, and publishes nothing", async () => {
    const owner = await operator();
    const { run, file: source, items: made } = await assembled(owner, [
      {
        kind: "STORY",
        state: "VERIFIED",
        title: "पुस्तकालय खुला",
        blocks: [
          { role: "HEADLINE", text: "पुस्तकालय खुला" },
          { text: "पहला <script> & अनुच्छेद\n\nदूसरा अनुच्छेद", bbox: [0.1, 0.2, 0.4, 0.5] },
          { text: "अगले पन्ने पर", page: 2, bbox: [0, 0, 1, 1] },
        ],
      },
      { kind: "AD", state: "VERIFIED" },
      { kind: "STORY" },
    ]);
    const [story, ad, unchecked] = made.map((c) => c.id);
    const url = `/imports/${run.id}/drafts`;

    expect((await post(await operator("contributor"), url, { candidateIds: [story] })).status).toBe(404);
    const refused = await post(owner, url, { candidateIds: [story, ad, unchecked] });
    expect(refused.status).toBe(409);
    expect(refused.body.error.details.map((d: { candidateId: number; code: string }) => [d.candidateId, d.code])).toEqual([
      [ad, "NOT_A_STORY"],
      [unchecked, "NOT_VERIFIED"],
    ]);
    expect(await prisma.article.count()).toBe(0);
    expect((await post(owner, url, { candidateIds: [999999] })).status).toBe(400);

    const res = await post(owner, url, { candidateIds: [story] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ state: "REVIEW_READY", drafts: [{ candidateId: story, created: true }] });
    const { articleId } = res.body.data.drafts[0];

    const article = await prisma.article.findUniqueOrThrow({
      where: { id: articleId },
      include: { workingRevision: true, pageLinks: { orderBy: { pageNumber: "asc" } } },
    });
    expect(article).toMatchObject({
      title: "पुस्तकालय खुला",
      publication: "UNRELEASED",
      isPublished: false,
      author: null,
      excerpt: null,
      editionId: source.editionId,
      pdfPageNumber: 1,
    });
    expect(article.workingRevision!.state).toBe("DRAFT");
    expect(article.content).toBe(
      "<p>पहला &lt;script&gt; &amp; अनुच्छेद</p><p>दूसरा अनुच्छेद</p><p>अगले पन्ने पर</p>",
    );
    expect(article.pageLinks.map((l) => [l.editionFileId, l.pageNumber, l.verified])).toEqual([
      [source.id, 1, true],
      [source.id, 2, true],
    ]);
    // The headline block counts as part of the printed area.
    expect(article.pageLinks[0].regions).toContainEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.3 });
    expect(await actions("Article", articleId)).toEqual(["article.create"]);

    const again = await post(owner, url, { candidateIds: [story] });
    expect(again.body.data.drafts).toMatchObject([{ articleId, created: false }]);
    expect(await prisma.article.count()).toBe(1);

    await post(owner, `/candidates/${unchecked}/verify`, { expectedVersion: 1 });
    const last = await post(owner, url, { candidateIds: [unchecked] });
    expect(last.body.data.state).toBe("COMPLETED");
    expect(await runState(run.id)).toBe("COMPLETED");
    expect(await actions("ImportRun", run.id)).toEqual(["import.drafts", "import.drafts", "import.drafts"]);
  });
});

describe("printed photos", () => {
  const picture = () =>
    sharp({ create: { width: 8, height: 6, channels: 3, background: "#246" } })
      .withExif({ IFD0: { Copyright: "secret-place" } })
      .jpeg()
      .toBuffer();

  /** Stands in for the worker's crop of one IMAGE block. */
  const crop = async (runId: number, page: number, key: string, body?: Buffer) =>
    s3Client.send(
      new PutObjectCommand({ Bucket: s3Bucket, Key: `derived/imports/${runId}/images/${page}/${key}.jpg`, Body: body ?? (await picture()) }),
    );

  const stored = async () =>
    ((await s3Client.send(new ListObjectsV2Command({ Bucket: s3Bucket, Prefix: "media/" }))).Contents ?? []).map((o) => o.Key!);
  const added = async (before: string[]) => (await stored()).filter((k) => !before.includes(k)).sort();
  const keyOf = (url: string) => url.replace("/api/", "");

  const story = (blocks: Block[]) => ({ kind: "STORY" as const, state: "VERIFIED" as const, title: "मेला", blocks });
  const photo = (bbox: number[], page = 1): Block => ({ role: "IMAGE", bbox, page });
  // bbox times 100000, rounded: the key both sides build.
  const BOXES = [
    { bbox: [0.1, 0.2, 0.5, 0.6], key: "10000-20000-50000-60000" },
    { bbox: [0.00007, 0.29, 0.57, 1], key: "7-29000-57000-100000" },
    { bbox: [0.2, 0.2, 0.3, 0.3], key: "20000-20000-30000-30000" },
  ];
  const draftsOf = (who: Staff, runId: number, candidateIds: number[]) => post(who, `/imports/${runId}/drafts`, { candidateIds });
  const article = (id: number) => prisma.article.findUniqueOrThrow({ where: { id }, include: { workingRevision: true } });

  it("brings them to the draft: first as the main picture, the rest after the text, still private", async () => {
    const owner = await operator();
    const [a, b] = BOXES;
    const { run, items: made } = await assembled(owner, [
      story([
        photo(a.bbox),
        { role: "CAPTION", text: "पहली तस्वीर का कैप्शन", bbox: a.bbox },
        { text: "पाठ" },
        photo(b.bbox, 2),
        { role: "CAPTION", text: "दूसरी तस्वीर का कैप्शन", page: 2 },
        { text: "आख़िरी अनुच्छेद", page: 2 },
      ]),
    ]);
    await crop(run.id, 1, a.key);
    await crop(run.id, 2, b.key);
    const before = await stored();

    const res = await draftsOf(owner, run.id, [made[0].id]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.drafts).toMatchObject([{ created: true, missingImages: 0 }]);
    const draft = await article(res.body.data.drafts[0].articleId);
    const main = draft.featuredImage!;
    expect(draft.imageCaption).toBe("पहली तस्वीर का कैप्शन");
    const inBody = /<img src="(\/api\/media\/[0-9a-f-]{36}\.webp)">/.exec(draft.content!)![1];
    expect(draft.content).toBe(
      `<p>पाठ</p><p>आख़िरी अनुच्छेद</p><img src="${inBody}"><p>दूसरी तस्वीर का कैप्शन</p>`,
    );
    expect(draft.imageAlt).toBeNull();
    expect(draft.workingRevision).toMatchObject({ featuredImage: main, content: draft.content });
    expect(await added(before)).toEqual([keyOf(main), keyOf(inBody)].sort());
    expect(await prisma.auditEvent.count({ where: { action: "media.upload", resourceId: { in: [main, inBody].map((u) => u.split("/").pop()!) } } })).toBe(2);
    const object = await s3Client.send(new GetObjectCommand({ Bucket: s3Bucket, Key: keyOf(main) }));
    const meta = await sharp(Buffer.from(await object.Body!.transformToByteArray())).metadata();
    expect([meta.format, meta.exif]).toEqual(["webp", undefined]);
    expect((await app().get(main)).status).toBe(404);
    expect((await app().get(inBody)).status).toBe(404);

    // The alt rule still applies, and the editor's save keeps the pictures.
    expect((await blockers(prisma, draft.id, draft.workingRevision!)).map((x) => x.code)).toContain("MISSING_ALT");
    const boss = await admin();
    const saved = await app()
      .put(`/api/articles/${draft.id}/draft`)
      .set(boss.bearer)
      .send({ content: draft.content, expectedVersion: draft.version });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await article(draft.id)).content).toContain(`<img src="${inBody}"`);

    const again = await draftsOf(owner, run.id, [made[0].id]);
    expect(again.body.data.drafts).toMatchObject([{ created: false, missingImages: 0 }]);
    expect(await added(before)).toHaveLength(2);
  });

  it("drafts anyway when a crop is missing or bad, and counts them", async () => {
    const owner = await operator();
    const [a, b, c] = BOXES;
    const { run, items: made } = await assembled(owner, [
      story([photo(a.bbox), photo(b.bbox), photo(c.bbox)]),
      story([{ text: "पाठ" }, photo(a.bbox, 2)]),
    ]);
    await crop(run.id, 1, b.key, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"));
    await crop(run.id, 1, c.key);
    const before = await stored();

    // AWS answers AccessDenied, not NoSuchKey, for a missing key when listing is not allowed.
    const real = s3Client.send.bind(s3Client) as (command: unknown) => Promise<never>;
    vi.spyOn(s3Client, "send").mockImplementation((async (command: unknown) => {
      if (command instanceof GetObjectCommand && command.input.Key!.endsWith(`${a.key}.jpg`)) {
        throw Object.assign(new Error("invented"), { name: "AccessDenied" });
      }
      return real(command);
    }) as never);
    const res = await draftsOf(owner, run.id, made.map((m) => m.id));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.drafts.map((d: { missingImages: number }) => d.missingImages)).toEqual([2, 1]);
    const [first, second] = await Promise.all(res.body.data.drafts.map((d: { articleId: number }) => article(d.articleId)));
    expect([keyOf(first.featuredImage!)]).toEqual(await added(before));
    expect(second).toMatchObject({ featuredImage: null, content: "<p>पाठ</p>" });
  });

  it("leaves no pictures or half-made drafts behind on refusal, failure or double submit", async () => {
    const owner = await operator();
    const [a, b] = BOXES;
    const { run, items: made } = await assembled(owner, [story([photo(a.bbox), photo(b.bbox)]), { kind: "STORY" }]);
    await crop(run.id, 1, a.key);
    await crop(run.id, 1, b.key);
    const before = await stored();
    const [id, unverified] = made.map((m) => m.id);
    const nothing = async () => {
      expect(await prisma.article.count()).toBe(0);
      expect(await added(before)).toEqual([]);
    };

    expect((await draftsOf(owner, run.id, [id, unverified])).status).toBe(409);
    await nothing();
    expect((await draftsOf(await operator(), run.id, [id])).status).toBe(404);
    await nothing();

    // Storage fails on the second picture.
    const real = s3Client.send.bind(s3Client) as (command: unknown) => Promise<never>;
    let puts = 0;
    const spy = vi.spyOn(s3Client, "send").mockImplementation((async (command: unknown) => {
      if (command instanceof PutObjectCommand && ++puts === 2) throw new Error("invented storage failure");
      return real(command);
    }) as never);
    expect((await draftsOf(owner, run.id, [id])).status).toBe(500);
    spy.mockRestore();
    await nothing();

    // The database fails after the pictures were copied.
    await prisma.$executeRawUnsafe(`ALTER TABLE "ArticlePageLink" ADD CONSTRAINT invented_failure CHECK (false) NOT VALID`);
    try {
      expect((await draftsOf(owner, run.id, [id])).status).toBe(500);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "ArticlePageLink" DROP CONSTRAINT invented_failure`);
    }
    await nothing();

    const both = await Promise.all([draftsOf(owner, run.id, [id]), draftsOf(owner, run.id, [id])]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both.map((r) => r.body.data.drafts[0].created).sort()).toEqual([false, true]);
    expect(await prisma.article.count()).toBe(1);
    expect(await added(before)).toHaveLength(2);
  });

  it("shows an unreleased picture to those who may open a story that uses it, and nobody else", async () => {
    const owner = await operator();
    const [a, b] = BOXES;
    const { run, items: made } = await assembled(owner, [story([photo(a.bbox), photo(b.bbox)])]);
    await crop(run.id, 1, a.key);
    await crop(run.id, 1, b.key);
    const desk = await operator("desk_editor");
    // Drafting is not a desk editor's job.
    expect((await draftsOf(desk, run.id, [made[0].id])).status).toBe(404);
    const { articleId } = (await draftsOf(owner, run.id, [made[0].id])).body.data.drafts[0];
    const draft = await article(articleId);
    const pictures = [draft.featuredImage!, /src="([^"]+)"/.exec(draft.content!)![1]];
    const unused = (await app().post("/api/upload/image").set((await admin()).bearer).attach("file", await picture(), "a.jpg")).body.url;

    const sees = async (who: Staff | null, story: number, status: number) => {
      for (const url of pictures) {
        const res = who ? await app().get(url).set(who.bearer) : await app().get(url);
        expect([url, res.status]).toEqual([url, status]);
        if (status === 200) expect(res.headers["cache-control"]).toBe("private, no-store");
      }
      // The same answer as the story itself gives.
      if (who) expect((await get(who, `/admin/articles/${story}`)).status === 200).toBe(status === 200);
    };

    await sees(owner, articleId, 200);
    expect((await app().get(unused).set(owner.bearer)).status).toBe(404);
    await sees(await operator(), articleId, 404);
    await sees(await signedIn(), articleId, 404);
    await sees(null, articleId, 404);
    // Not theirs, so they cannot open it: there is no way to assign a story yet.
    await sees(desk, articleId, 404);

    await prisma.session.update({ where: { id: owner.sessionId }, data: { mfaVerifiedAt: null } });
    for (const url of pictures) expect((await app().get(url).set(owner.bearer)).status).toBe(404);
    await prisma.user.update({ where: { id: owner.user.id }, data: { status: "SUSPENDED" } });
    for (const url of pictures) expect((await app().get(url).set(owner.bearer)).status).toBe(404);

    await prisma.article.update({ where: { id: articleId }, data: { createdById: desk.user.id } });
    await sees(desk, articleId, 200);
    expect((await app().get(unused).set(desk.bearer)).status).toBe(404);
  });
});
