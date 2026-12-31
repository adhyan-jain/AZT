import { createHash, randomUUID } from "node:crypto";
import { CopyObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDueJobs } from "@/jobs/runner";
import { clock } from "@/lib/clock";
import { s3Bucket, s3Client } from "@/lib/s3";
import { keys } from "@/modules/issues/model";
import { PART_BYTES } from "@/modules/issues/schemas";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

type Staff = Awaited<ReturnType<typeof admin>>;

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
// Invented bytes with a PDF signature; `tag` makes each file distinct.
const pdfBytes = (tag: string = randomUUID(), length = 2000) => {
  const buffer = Buffer.alloc(length, 0x20);
  buffer.write(`%PDF-1.7\n% ${tag}\n`);
  return buffer;
};

const post = (who: Staff, url: string, body?: object) => app().post(url).set(who.bearer).send(body);

const version = async (id: number) => (await prisma.edition.findUniqueOrThrow({ where: { id } })).version;

async function newIssue(who: Staff, body: object = {}) {
  const res = await post(who, "/api/editions", {
    title: "नमूना अंक",
    startDate: "2026-12-13",
    endDate: "2027-01-13",
    ...body,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: number; slug: string };
}

const putPart = (who: Staff, fileId: number, n: number, body: Buffer) =>
  app().put(`/api/edition-files/${fileId}/parts/${n}`).set(who.bearer).set("Content-Type", "application/octet-stream").send(body);

async function upload(who: Staff, editionId: number, bytes = pdfBytes(), declared: object = {}) {
  const created = await post(who, `/api/editions/${editionId}/files`, {
    name: "issue.pdf",
    size: bytes.length,
    sha256: sha(bytes),
    ...declared,
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const { fileId } = created.body.data;
  for (let n = 1; (n - 1) * PART_BYTES < bytes.length; n++) {
    expect((await putPart(who, fileId, n, bytes.subarray((n - 1) * PART_BYTES, n * PART_BYTES))).status).toBe(200);
  }
  return { fileId: fileId as number, bytes };
}

/** Stands in for the worker's edition.prepare job. */
async function prepare(fileId: number, pages = 2) {
  const file = await prisma.editionFile.findUniqueOrThrow({ where: { id: fileId } });
  for (let n = 1; n <= pages; n++) {
    for (const kind of ["preview", "thumb"] as const) {
      await s3Client.send(
        new PutObjectCommand({
          Bucket: s3Bucket,
          Key: keys.page(file.editionId, fileId, n, kind),
          Body: Buffer.from(`${kind}-${fileId}-${n}`),
          ContentType: "image/jpeg",
        }),
      );
    }
    await prisma.editionPage.create({ data: { fileId, pageNumber: n, state: "READY" } });
  }
  await s3Client.send(new CopyObjectCommand({
    Bucket: s3Bucket,
    CopySource: `${s3Bucket}/${keys.source(file.editionId, fileId)}`,
    Key: keys.publicPdf(file.editionId, fileId),
  }));
  await prisma.editionFile.update({ where: { id: fileId },
    data: { state: "READY", pageCount: pages, validation: "VALIDATED", scanStatus: "NOT_SCANNED",
      publicPdf: true, publicPdfSha256: file.sha256 },
  });
}

async function readyFile(who: Staff, editionId: number, bytes = pdfBytes()) {
  const { fileId } = await upload(who, editionId, bytes);
  const res = await post(who, `/api/edition-files/${fileId}/complete`);
  expect(res.body.data?.state, JSON.stringify(res.body)).toBe("CHECKING");
  await prepare(fileId);
  return { fileId, bytes };
}

const approve = async (who: Staff, id: number, fileId: number, bytes: Buffer) =>
  post(who, `/api/editions/${id}/approve`, {
    fileId,
    sha256: sha(bytes),
    clearedWholeFile: true,
    expectedVersion: await version(id),
  });

async function liveIssue(who: Staff, body: object = {}) {
  const issue = await newIssue(who, body);
  const file = await readyFile(who, issue.id);
  expect((await approve(who, issue.id, file.fileId, file.bytes)).status).toBe(200);
  expect((await post(who, `/api/editions/${issue.id}/release`)).status).toBe(200);
  return { ...issue, ...file };
}

const assetUrls = (slug: string) =>
  ["pdf", "cover", "pages/1/preview", "pages/2/thumb"].map((p) => `/api/editions/${slug}/${p}`);

describe("upload", () => {
  it("resumes, accepts a resent part and refuses wrong sizes and non-PDF bytes", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const bytes = pdfBytes("two-parts", PART_BYTES + 100);
    const declare = { name: "issue.pdf", size: bytes.length, sha256: sha(bytes) };
    const created = (await post(boss, `/api/editions/${id}/files`, declare)).body.data;
    expect(created).toMatchObject({ partSize: PART_BYTES, uploadedParts: [], state: "UPLOADING" });
    const fileId = created.fileId;

    expect((await putPart(boss, fileId, 1, Buffer.alloc(PART_BYTES, 1))).body.error.code).toBe("VALIDATION");
    expect((await putPart(boss, fileId, 1, bytes.subarray(0, 100))).body.error.code).toBe("VALIDATION");
    expect((await putPart(boss, fileId, 3, bytes.subarray(0, 100))).status).toBe(400);
    expect((await putPart(boss, fileId, 1, Buffer.alloc(PART_BYTES + 1))).status).toBeGreaterThanOrEqual(400);
    expect((await putPart(boss, fileId, 2, bytes.subarray(PART_BYTES))).status).toBe(200);

    const early = await post(boss, `/api/edition-files/${fileId}/complete`);
    expect(early.body.error).toMatchObject({ code: "BLOCKED", details: { missingParts: [1] } });

    // Selecting the same file again continues the same upload.
    const again = (await post(boss, `/api/editions/${id}/files`, declare)).body.data;
    expect(again).toMatchObject({ fileId, uploadedParts: [2] });

    expect((await putPart(boss, fileId, 1, bytes.subarray(0, PART_BYTES))).status).toBe(200);
    expect((await putPart(boss, fileId, 1, bytes.subarray(0, PART_BYTES))).status).toBe(200);
    const done = await post(boss, `/api/edition-files/${fileId}/complete`);
    expect(done.body.data).toMatchObject({ state: "CHECKING", sha256: sha(bytes) });
    expect(await prisma.job.findFirst()).toMatchObject({
      type: "edition.prepare",
      dedupeKey: `edition.prepare:${fileId}`,
      payload: { fileId },
      status: "QUEUED",
    });
    expect((await putPart(boss, fileId, 1, bytes.subarray(0, PART_BYTES))).body.error.code).toBe("ILLEGAL_TRANSITION");
    const status = (await app().get(`/api/edition-files/${fileId}`).set(boss.bearer)).body.data;
    expect(status).toMatchObject({ state: "CHECKING", uploadedParts: [1, 2], progress: 0 });
    expect(JSON.stringify(status)).not.toContain("uploadId");
  });

  it("counts a page as done once its text is read or it failed, not once it has a preview", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const { fileId } = await upload(boss, id);
    await post(boss, `/api/edition-files/${fileId}/complete`);
    await prisma.editionFile.update({ where: { id: fileId }, data: { pageCount: 4 } });
    await prisma.editionPage.createMany({
      data: [1, 2, 3, 4].map((pageNumber) => ({
        fileId,
        pageNumber,
        state: "READY" as const,
        ...(pageNumber === 1 && { textContent: "आविष्कृत पाठ", textQuality: "TEXT" as const }),
      })),
    });

    const both = async (progress: number) => {
      const status = (await app().get(`/api/edition-files/${fileId}`).set(boss.bearer)).body.data;
      const issue = (await app().get(`/api/admin/editions/${id}`).set(boss.bearer)).body.data;
      expect(status.progress).toBe(progress);
      expect(issue.files[0].progress).toBe(progress);
      expect(JSON.stringify([status, issue])).not.toMatch(/textContent|textQuality|आविष्कृत/);
    };
    await both(25);
    const page = (pageNumber: number) => ({ fileId_pageNumber: { fileId, pageNumber } });
    await prisma.editionPage.update({ where: page(2), data: { state: "FAILED" } });
    await both(50);
    // NONE means read, with nothing readable on the page.
    await prisma.editionPage.update({ where: page(3), data: { textQuality: "NONE" } });
    await prisma.editionPage.update({ where: page(4), data: { textQuality: "OCR" } });
    await both(99);
  });

  it("rejects bytes that differ from the declared checksum", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const { fileId } = await upload(boss, id, pdfBytes(), { sha256: "0".repeat(64) });
    const res = await post(boss, `/api/edition-files/${fileId}/complete`);
    expect(res.body.data.state).toBe("REJECTED");
    expect(await prisma.job.count()).toBe(0);
  });

  it("refuses non-PDF names and bytes, and a second copy of the same file", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    expect((await post(boss, `/api/editions/${id}/files`, { name: "a.exe", size: 10 })).status).toBe(400);
    const zip = (await post(boss, `/api/editions/${id}/files`, { name: "a.pdf", size: 8 })).body.data;
    expect((await putPart(boss, zip.fileId, 1, Buffer.from("PK\x03\x04abcd"))).body.error.code).toBe("VALIDATION");

    const first = await readyFile(boss, id);
    const same = await post(boss, `/api/editions/${id}/files`, {
      name: "copy.pdf",
      size: first.bytes.length,
      sha256: sha(first.bytes),
    });
    expect(same.body.data).toMatchObject({ fileId: first.fileId, state: "READY" });

    // Without a declared checksum the copy is only found on completion.
    const copy = await upload(boss, id, first.bytes, { sha256: undefined });
    const res = await post(boss, `/api/edition-files/${copy.fileId}/complete`);
    expect(res.body.error).toMatchObject({ code: "CONFLICT", details: { fileId: first.fileId } });
    expect((await prisma.editionFile.findUnique({ where: { id: copy.fileId } }))!.state).toBe("CANCELLED");
  });

  it("cancels and retries only from the right states", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const open = await upload(boss, id);
    expect((await post(boss, `/api/edition-files/${open.fileId}/retry`)).body.error.code).toBe("ILLEGAL_TRANSITION");
    expect((await post(boss, `/api/edition-files/${open.fileId}/cancel`)).status).toBe(200);
    for (const action of ["cancel", "retry", "complete"]) {
      const res = await post(boss, `/api/edition-files/${open.fileId}/${action}`);
      expect(res.body.error.code, action).toBe("ILLEGAL_TRANSITION");
    }
    const ready = await readyFile(boss, id);
    for (const action of ["cancel", "retry"]) {
      const res = await post(boss, `/api/edition-files/${ready.fileId}/${action}`);
      expect(res.body.error.code, action).toBe("ILLEGAL_TRANSITION");
    }
  });

  it("rejects a file whose preparation job died, and lets it be retried", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const { fileId } = await upload(boss, id);
    await post(boss, `/api/edition-files/${fileId}/complete`);
    await prisma.job.updateMany({ data: { status: "DEAD" } });
    await runDueJobs();
    const status = (await app().get(`/api/edition-files/${fileId}`).set(boss.bearer)).body.data;
    expect(status).toMatchObject({ state: "REJECTED", issues: [{ code: "PREPARE_FAILED" }] });
    expect((await post(boss, `/api/edition-files/${fileId}/retry`)).body.data.state).toBe("CHECKING");
    expect(await prisma.job.findFirst()).toMatchObject({ status: "QUEUED", attempts: 0 });
  });
});

describe("approval, release and withdrawal", () => {
  it("replays approval once and checks the exact derivative before release", async () => {
    const boss = await admin();
    const issue = await newIssue(boss);
    const { fileId, bytes } = await readyFile(boss, issue.id);
    const input = { fileId, sha256: sha(bytes), clearedWholeFile: true, expectedVersion: await version(issue.id) };
    const send = () => app().post(`/api/editions/${issue.id}/approve`).set(boss.bearer)
      .set("Idempotency-Key", "repeat-clearance").send(input);
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await prisma.auditEvent.count({ where: { action: "edition.approve", resourceId: String(issue.id) } })).toBe(1);
    await prisma.editionFile.update({ where: { id: fileId }, data: { publicPdfSha256: "1".repeat(64) } });
    expect((await post(boss, `/api/editions/${issue.id}/release`)).body.error.code).toBe("BLOCKED");
  });
  it("walks the states and refuses every illegal edge", async () => {
    const boss = await admin();
    const issue = await newIssue(boss);
    const act = async (action: string, body: object = {}) =>
      (await post(boss, `/api/editions/${issue.id}/${action}`, body)).body.error?.code ?? "ok";

    expect(await act("withdraw", { reason: "x" })).toBe("ILLEGAL_TRANSITION"); // UNRELEASED
    expect(await act("release")).toBe("BLOCKED");
    const file = await readyFile(boss, issue.id);
    expect((await approve(boss, issue.id, file.fileId, pdfBytes())).body.error.code).toBe("CONFLICT");
    expect((await approve(boss, issue.id, file.fileId, file.bytes)).status).toBe(200);
    expect(await act("release")).toBe("ok");
    expect(await act("release")).toBe("ILLEGAL_TRANSITION"); // LIVE with nothing new
    expect((await app().delete(`/api/editions/${issue.id}`).set(boss.bearer)).body.error.code).toBe("BLOCKED");
    expect(await act("withdraw", {})).toBe("VALIDATION");
    expect(await act("withdraw", { reason: "गलत पन्ना" })).toBe("ok");
    expect(await act("withdraw", { reason: "again" })).toBe("ILLEGAL_TRANSITION"); // WITHDRAWN
    expect(await act("release")).toBe("BLOCKED"); // the old approval is gone
    expect((await approve(boss, issue.id, file.fileId, file.bytes)).status).toBe(200);
    expect(await act("release")).toBe("ok");
    const audit = await prisma.auditEvent.findFirst({ where: { action: "edition.withdraw", actorId: boss.user.id } });
    expect(audit!.reason).toBe("गलत पन्ना");
  });

  it("voids approval when the dates, the cover or the file change", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const file = await readyFile(boss, id);
    const approved = async () => (await app().get(`/api/admin/editions/${id}`).set(boss.bearer)).body.data.approval;
    const release = async () => (await post(boss, `/api/editions/${id}/release`)).body.error?.code;

    for (const change of [
      async () => app().patch(`/api/editions/${id}`).set(boss.bearer).send({ endDate: "2027-01-14", expectedVersion: await version(id) }),
      async () => post(boss, `/api/editions/${id}/cover`, { pageNumber: 2, expectedVersion: await version(id) }),
      async () => {
        const next = await upload(boss, id);
        return post(boss, `/api/edition-files/${next.fileId}/complete`);
      },
    ]) {
      expect((await approve(boss, id, file.fileId, file.bytes)).status).toBe(200);
      expect(await approved()).toMatchObject({ valid: true });
      expect((await change()).status).toBe(200);
      expect(await approved()).toBeNull();
      expect(await release()).toBe("BLOCKED");
    }
  });

  it("keeps the old file public until a correction is approved and released", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    const body = async () => (await app().get(`/api/editions/${live.slug}/pdf`)).body as Buffer;
    const next = await readyFile(boss, live.id);
    expect(sha(await body())).toBe(sha(live.bytes));

    expect((await app().patch(`/api/editions/${live.id}`).set(boss.bearer).send({ startDate: "2026-12-14", expectedVersion: await version(live.id) })).body.error.code).toBe("BLOCKED");
    expect((await approve(boss, live.id, next.fileId, next.bytes)).status).toBe(200);
    expect((await post(boss, `/api/editions/${live.id}/release`)).status).toBe(200);
    expect(sha(await body())).toBe(sha(next.bytes));
    expect((await prisma.editionFile.findUnique({ where: { id: live.fileId } }))!.state).toBe("REPLACED");
  });

  it("answers 409 to a stale version", async () => {
    const boss = await admin();
    const { id } = await newIssue(boss);
    const patch = (title: string) => app().patch(`/api/editions/${id}`).set(boss.bearer).send({ title, expectedVersion: 1 });
    expect((await patch("एक")).status).toBe(200);
    const stale = await patch("दो");
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: "CONFLICT", details: { currentVersion: 2 } });
  });

  it("releases once, however many times it is asked", async () => {
    const boss = await admin();
    const prepared = async (month: string) => {
      const issue = await newIssue(boss, { startDate: `2026-${month}-13`, endDate: `2026-${month}-20` });
      const file = await readyFile(boss, issue.id);
      await approve(boss, issue.id, file.fileId, file.bytes);
      return issue.id;
    };
    const releases = (id: number) => prisma.auditEvent.count({ where: { action: "edition.release", resourceId: String(id) } });

    const concurrent = await prepared("03");
    const results = await Promise.all([1, 2].map(() => post(boss, `/api/editions/${concurrent}/release`)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await releases(concurrent)).toBe(1);

    const repeated = await prepared("04");
    const send = () => post(boss, `/api/editions/${repeated}/release`).set("Idempotency-Key", "release-1");
    const first = await send();
    const second = await send();
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await releases(repeated)).toBe(1);
  });
});

describe("who may do what", () => {
  it("allows each command by role and refuses the rest, including MFA pending", async () => {
    const boss = await admin();
    const issue = await newIssue(boss);
    const file = await readyFile(boss, issue.id);
    const viewer = await signedIn();
    const contributor = await signedIn();
    const operator = await signedIn();
    const publisher = await signedIn();
    for (const [who, preset] of [
      [contributor, "contributor"],
      [operator, "production_operator"],
      [publisher, "publisher"],
    ] as const) {
      await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey: preset } });
    }
    const pendingAdmin = await admin();
    await prisma.session.update({ where: { id: pendingAdmin.sessionId }, data: { mfaVerifiedAt: null } });

    const commands = [
      (w: Staff) => app().patch(`/api/editions/${issue.id}`).set(w.bearer).send({ title: "x", expectedVersion: 1 }),
      (w: Staff) => app().delete(`/api/editions/${issue.id}`).set(w.bearer),
      (w: Staff) => post(w, `/api/editions/${issue.id}/files`, { name: "a.pdf", size: 10 }),
      (w: Staff) => post(w, `/api/editions/${issue.id}/cover`, { pageNumber: 1, expectedVersion: 1 }),
      (w: Staff) => post(w, `/api/editions/${issue.id}/approve`, { fileId: file.fileId, sha256: sha(file.bytes), clearedWholeFile: true, expectedVersion: 1 }),
      (w: Staff) => post(w, `/api/editions/${issue.id}/release`),
      (w: Staff) => post(w, `/api/editions/${issue.id}/withdraw`, { reason: "x" }),
      (w: Staff) => app().get(`/api/edition-files/${file.fileId}`).set(w.bearer),
      (w: Staff) => putPart(w, file.fileId, 1, pdfBytes()),
      (w: Staff) => post(w, `/api/edition-files/${file.fileId}/complete`),
      (w: Staff) => post(w, `/api/edition-files/${file.fileId}/cancel`),
      (w: Staff) => post(w, `/api/edition-files/${file.fileId}/retry`),
      (w: Staff) => app().get(`/api/admin/editions/${issue.id}`).set(w.bearer),
    ];
    for (const [who, status] of [[viewer, 403], [contributor, 404], [operator, 404], [pendingAdmin, 403]] as const) {
      for (const [i, run] of commands.entries()) {
        const res = await run(who);
        expect(res.status, `command ${i}`).toBe(status);
      }
    }
    for (const run of commands) expect((await run({ ...boss, bearer: {} as Staff["bearer"] })).status).toBe(401);

    // Operator: their own issues, never release. Publisher: release, never edit.
    const own = await newIssue(operator, { special: true });
    const theirs = await readyFile(operator, own.id);
    expect((await app().get(`/api/admin/editions/${own.id}`).set(operator.bearer)).status).toBe(200);
    expect((await app().get("/api/admin/editions").set(operator.bearer)).body.data.map((e: any) => e.id)).toEqual([own.id]);
    expect((await approve(operator, own.id, theirs.fileId, theirs.bytes)).status).toBe(403);
    expect((await post(operator, `/api/editions/${own.id}/release`)).status).toBe(403);
    expect((await post(publisher, "/api/editions", { title: "x", startDate: "2028-01-01", endDate: "2028-02-01" })).status).toBe(403);
    expect((await post(publisher, `/api/editions/${own.id}/files`, { name: "a.pdf", size: 10 })).status).toBe(403);
    expect((await approve(publisher, own.id, theirs.fileId, theirs.bytes)).status).toBe(200);
    expect((await post(publisher, `/api/editions/${own.id}/release`)).status).toBe(200);
    expect((await post(publisher, `/api/editions/${own.id}/withdraw`, { reason: "x" })).status).toBe(200);
  });
});

describe("what readers can reach", () => {
  const expectHidden = async (slug: string, extra: Record<string, string> = {}) => {
    for (const url of [`/api/editions/${slug}`, ...assetUrls(slug)]) {
      expect((await app().get(url).set(extra)).status, url).toBe(404);
      expect((await app().get(url).set({ ...extra, Range: "bytes=0-10" })).status, url).toBe(404);
      expect((await app().head(url).set(extra)).status, url).toBe(404);
    }
    expect((await app().get("/api/editions")).body.data.map((e: any) => e.slug)).not.toContain(slug);
    expect(JSON.stringify((await app().get("/api/editions/current")).body)).not.toContain(slug);
  };

  it("shows nothing of an unreleased or withdrawn issue on any route", async () => {
    const boss = await admin();
    const viewer = await signedIn();
    const issue = await newIssue(boss);
    const file = await readyFile(boss, issue.id);
    await expectHidden(issue.slug);
    await expectHidden(issue.slug, viewer.bearer);
    for (const url of assetUrls(issue.slug)) {
      const res = await app().get(url).set(boss.bearer);
      expect(res.status, url).toBe(200);
      expect(res.headers["cache-control"]).toBe("private, no-store");
    }

    await approve(boss, issue.id, file.fileId, file.bytes);
    await post(boss, `/api/editions/${issue.id}/release`);
    for (const url of assetUrls(issue.slug)) expect((await app().get(url)).status, url).toBe(200);

    await post(boss, `/api/editions/${issue.id}/withdraw`, { reason: "x" });
    await expectHidden(issue.slug);
    await expectHidden(issue.slug, viewer.bearer);
  });

  it("serves a live issue with ranges and safe public fields", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    const url = `/api/editions/${live.slug}/pdf`;
    const full = await app().get(url);
    expect(sha(full.body)).toBe(sha(live.bytes));
    expect(full.headers).toMatchObject({
      "content-type": "application/pdf",
      "accept-ranges": "bytes",
      "content-length": String(live.bytes.length),
      "cache-control": "public, max-age=60, must-revalidate",
    });
    const part = await app().get(url).set("Range", "bytes=0-4");
    expect([part.status, part.headers["content-range"], part.body.toString()]).toEqual([206, `bytes 0-4/${live.bytes.length}`, "%PDF-"]);
    const tail = await app().get(url).set("Range", "bytes=-10");
    expect(tail.body.length).toBe(10);
    expect((await app().get(url).set("Range", "bytes=999999-")).status).toBe(416);
    expect((await app().get(url).set("If-None-Match", full.headers.etag!)).status).toBe(304);

    const data = (await app().get(`/api/editions/${live.slug}`)).body.data;
    expect(data).toMatchObject({ publication: "LIVE", pageCount: 2, pdfUrl: null, coverImage: `/api/editions/${encodeURIComponent(live.slug)}/cover` });
    expect(data.pages).toHaveLength(2);
    expect(JSON.stringify(data)).not.toMatch(/approval|liveFileId|withdrawReason|createdById/);
  });

  it("says nothing about a hidden issue through its articles", async () => {
    const boss = await admin();
    const issue = await newIssue(boss);
    await prisma.article.create({ data: { title: "खबर", slug: "khabar", isPublished: true, editionId: issue.id, pdfPageNumber: 2 } });
    for (const url of ["/api/articles", "/api/articles/khabar"]) {
      const text = JSON.stringify((await app().get(url)).body);
      expect(text).not.toContain(issue.slug);
      expect(text).toContain('"editionId":null');
    }
  });
});

describe("a replacement file on a live issue", () => {
  async function replacement(who: Staff, id: number, pages: number) {
    const file = await upload(who, id);
    expect((await post(who, `/api/edition-files/${file.fileId}/complete`)).body.data.state).toBe("CHECKING");
    await prepare(file.fileId, pages);
    return file;
  }
  const staffView = async (who: Staff, id: number) => (await app().get(`/api/admin/editions/${id}`).set(who.bearer)).body.data;
  const release = async (who: Staff, id: number, file: { fileId: number; bytes: Buffer }) => {
    expect((await approve(who, id, file.fileId, file.bytes)).status).toBe(200);
    expect((await post(who, `/api/editions/${id}/release`)).status).toBe(200);
  };

  it("can be previewed by staff page by page while readers keep the old one", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    const next = await replacement(boss, live.id, 3);
    const publisher = await signedIn();
    await prisma.roleGrant.create({ data: { userId: publisher.user.id, roleKey: "publisher" } });

    const view = await staffView(publisher, live.id);
    expect(view).toMatchObject({ fileId: next.fileId, liveFileId: live.fileId, blockers: [] });
    expect(view.pages).toHaveLength(3);

    const base = `/api/edition-files/${next.fileId}`;
    const pdf = await app().get(`${base}/pdf`).set(publisher.bearer);
    expect(pdf.headers).toMatchObject({ "cache-control": "private, no-store", "content-type": "application/pdf" });
    expect(sha(pdf.body)).toBe(sha(next.bytes));
    const part = await app().get(`${base}/pdf`).set(publisher.bearer).set("Range", "bytes=0-4");
    expect([part.status, part.body.toString()]).toEqual([206, "%PDF-"]);
    for (const kind of ["preview", "thumb"]) {
      const image = await app().get(`${base}/pages/3/${kind}`).set(publisher.bearer);
      expect(image.body.toString()).toBe(`${kind}-${next.fileId}-3`);
      expect(image.headers["cache-control"]).toBe("private, no-store");
    }
    expect((await app().get(`${base}/pages/4/thumb`).set(publisher.bearer)).status).toBe(404);

    const viewer = await signedIn();
    const pending = await admin();
    await prisma.session.update({ where: { id: pending.sessionId }, data: { mfaVerifiedAt: null } });
    for (const url of [`${base}/pdf`, `${base}/pages/1/preview`, `${base}/pages/1/thumb`]) {
      expect((await app().get(url)).status, url).toBe(401);
      expect((await app().get(url).set(viewer.bearer)).status, url).toBe(403);
      expect((await app().get(url).set(pending.bearer)).status, url).toBe(403);
    }
    // The public address still shows the released file, even to staff.
    expect(sha((await app().get(`/api/editions/${live.slug}/pdf`).set(boss.bearer)).body)).toBe(sha(live.bytes));
    expect((await app().get(`/api/editions/${live.slug}/pages/3/preview`).set(boss.bearer)).status).toBe(404);
  });

  it("checks the cover page in the file awaiting approval, not in any ready file", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    const cover = async (pageNumber: number) =>
      post(boss, `/api/editions/${live.id}/cover`, { pageNumber, expectedVersion: await version(live.id) });

    await replacement(boss, live.id, 3);
    expect((await cover(3)).status).toBe(200);
    await replacement(boss, live.id, 1);
    expect((await cover(2)).body.error.code).toBe("VALIDATION");

    const shown = (await staffView(boss, live.id)).fileId;
    const unfinished = await upload(boss, live.id);
    const view = await staffView(boss, live.id);
    expect(view.fileId).toBe(unfinished.fileId);
    expect(view.blockers.map((b: any) => b.code)).toEqual(["FILE_UPLOADING"]);
    // A rejected upload does not push a good replacement out of view.
    await prisma.editionFile.update({ where: { id: unfinished.fileId }, data: { state: "REJECTED" } });
    expect((await staffView(boss, live.id)).fileId).toBe(shown);
  });

  it("can be rolled back by uploading the earlier file again", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    await release(boss, live.id, await replacement(boss, live.id, 2));
    expect((await prisma.editionFile.findUniqueOrThrow({ where: { id: live.fileId } })).state).toBe("REPLACED");

    // With a declared checksum, so the check at creation is exercised.
    const again = await upload(boss, live.id, live.bytes);
    expect(again.fileId).not.toBe(live.fileId);
    expect((await post(boss, `/api/edition-files/${again.fileId}/complete`)).body.data.state).toBe("CHECKING");
    await prepare(again.fileId);
    await release(boss, live.id, { fileId: again.fileId, bytes: live.bytes });
    expect(sha((await app().get(`/api/editions/${live.slug}/pdf`)).body)).toBe(sha(live.bytes));
  });

  it("accepts earlier bytes at completion too, when no checksum was declared", async () => {
    const boss = await admin();
    const live = await liveIssue(boss);
    await release(boss, live.id, await replacement(boss, live.id, 2));
    const again = (await post(boss, `/api/editions/${live.id}/files`, { name: "issue.pdf", size: live.bytes.length })).body.data;
    expect((await putPart(boss, again.fileId, 1, live.bytes)).status).toBe(200);
    expect((await post(boss, `/api/edition-files/${again.fileId}/complete`)).body.data?.state).toBe("CHECKING");
  });
});

describe("issue dates", () => {
  it("handles December to January and the 13th at midnight in India", async () => {
    const boss = await admin();
    await liveIssue(boss); // 13 Dec 2026 to 13 Jan 2027
    const current = async (instant: string) => {
      vi.spyOn(clock, "now").mockReturnValue(new Date(instant));
      const { data } = (await app().get("/api/editions/current")).body;
      vi.restoreAllMocks();
      return [data.current?.startDate ?? null, data.latest?.startDate ?? null, data.isLate];
    };
    const start = "2026-12-12T18:30:00.000Z";
    expect(await current("2026-12-12T18:29:59.999Z")).toEqual([null, null, false]);
    expect(await current(start)).toEqual([start, start, false]);
    expect(await current("2027-01-01T00:00:00Z")).toEqual([start, start, false]);
    expect(await current("2027-01-12T18:29:59.999Z")).toEqual([start, start, false]);
    // 13 January 00:00 IST: the period is over and the next issue is not out.
    expect(await current("2027-01-12T18:30:00.000Z")).toEqual([null, start, true]);
  });

  it("refuses overlapping regular issues, but not adjacent or special ones", async () => {
    const boss = await admin();
    await newIssue(boss);
    const tryCreate = (body: object) => post(boss, "/api/editions", { title: "x", ...body });
    const overlap = { startDate: "2027-01-12", endDate: "2027-02-13" };
    expect((await tryCreate(overlap)).body.error.code).toBe("CONFLICT");
    expect((await tryCreate({ ...overlap, special: true })).status).toBe(201);
    expect((await tryCreate({ startDate: "2027-01-13", endDate: "2027-02-13" })).status).toBe(201);
    expect((await tryCreate({ startDate: "2027-05-01", endDate: "2027-05-01" })).body.error.code).toBe("VALIDATION");
    const race = await Promise.all([1, 2].map(() => tryCreate({ startDate: "2027-06-13", endDate: "2027-07-13" })));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});
