import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { clock } from "@/lib/clock";
import { FILE_TRANSITIONS } from "@/lib/machines/issue";
import { CANDIDATE_TRANSITIONS, RUN_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import { MAX_PDF_BYTES, MAX_QUARK_BYTES } from "@/modules/issues/schemas";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);

const post = (who: Awaited<ReturnType<typeof admin>>, path: string, body?: object) =>
  app().post(`/api${path}`).set(who.bearer).send(body);

describe("paper intake", () => {
  it("accepts a Quark project above the PDF limit and quarantines it", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "intake" } });
    const path = `/editions/${edition.id}/files`;
    expect((await post(staff, path, { name: "edition.pdf", size: MAX_PDF_BYTES + 1 })).status).toBe(400);
    expect((await post(staff, path, { name: "edition.qxp", size: MAX_QUARK_BYTES + 1 })).status).toBe(400);
    const large = await post(staff, path, { name: "edition.qxd", size: MAX_PDF_BYTES + 100 });
    expect(large.status).toBe(201);
    expect(await prisma.editionFile.findUnique({ where: { id: large.body.data.fileId } })).toMatchObject({
      kind: "QUARK", validation: "QUARANTINED", state: "UPLOADING",
    });
    expect((await post(staff, `/edition-files/${large.body.data.fileId}/cancel`)).status).toBe(200);
    const content = Buffer.from("\0\0MMXPR3sample");
    const digest = createHash("sha256").update(content).digest("hex");
    const response = await post(staff, path, { name: "small.qxp", size: content.length, sha256: digest });
    const { fileId } = response.body.data;
    const part = (bytes: Buffer) => app().put(`/api/edition-files/${fileId}/parts/1`).set(staff.bearer)
      .set("Content-Type", "application/octet-stream").send(bytes);
    expect((await part(Buffer.alloc(content.length))).status).toBe(400);
    expect((await part(content)).status).toBe(200);
    expect((await post(staff, `/edition-files/${fileId}/interrupt`)).body.data.state).toBe("INTERRUPTED");
    const resumed = await post(staff, path, {
      name: "small.qxp", size: content.length, sha256: digest,
    });
    expect(resumed.status).toBe(201);
    expect(resumed.body.data).toMatchObject({ fileId, state: "UPLOADING", uploadedParts: [1] });
    expect((await post(staff, `/edition-files/${fileId}/complete`)).status).toBe(200);
    expect(await prisma.editionFile.findUnique({ where: { id: fileId } })).toMatchObject({
      state: "CHECKING", validation: "QUARANTINED", sha256: digest,
    });
    expect((await app().get(`/api/edition-files/${fileId}/pdf`).set(staff.bearer)).status).toBe(404);
  });

  it("hands an exported PDF to the waiting import and keeps it quarantined during preflight", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "export", expectedPages: 3 } });
    const archive = await prisma.editionFile.create({
      data: { editionId: edition.id, name: "paper.qxp", size: 88, kind: "QUARK", state: "NEEDS_EXPORT", validation: "VALIDATED" },
    });
    const waiting = await prisma.importRun.create({ data: { editionFileId: archive.id, state: "NEEDS_EXPORT" } });
    const bytes = Buffer.from("%PDF-1.7\nsynthetic");
    const result = await post(staff, `/editions/${edition.id}/files`, { name: "paper.pdf", size: bytes.length, exportForId: archive.id });
    expect(result.status).toBe(201);
    const { fileId } = result.body.data;
    const path = `/api/edition-files/${fileId}`;
    expect((await app().put(`${path}/parts/1`).set(staff.bearer).set("Content-Type", "application/octet-stream").send(bytes)).status).toBe(200);
    expect((await post(staff, `/edition-files/${fileId}/complete`)).body.data.state).toBe("CHECKING");
    expect(await prisma.importRun.findMany()).toMatchObject([{ id: waiting.id, state: "PREFLIGHT", editionFileId: archive.id }]);
    expect((await app().get(`${path}/pdf`).set(staff.bearer)).status).toBe(404);
    expect((await app().get("/api/editions/export/pdf").set(staff.bearer)).status).toBe(404);
  });

  it("pauses and resumes without resetting a completed page or job", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "pause" } });
    const file = await prisma.editionFile.create({ data: { editionId: edition.id, name: "paper.pdf", size: 88, state: "READY" } });
    const run = await prisma.importRun.create({
      data: { editionFileId: file.id, state: "RUNNING", pages: { create: [{ pageNumber: 1, state: "DONE" }, { pageNumber: 2 }] } },
    });
    const prefix = `/imports/${run.id}`;
    expect((await post(staff, `${prefix}/resume`)).status).toBe(409);
    expect((await post(staff, `${prefix}/pause`)).body.data.state).toBe("PAUSED");
    expect((await post(staff, `${prefix}/resume`)).body.data.state).toBe("QUEUED");
    expect(await prisma.importPage.findMany({ orderBy: { pageNumber: "asc" } })).toMatchObject([
      { pageNumber: 1, state: "DONE" }, { pageNumber: 2, state: "PENDING" },
    ]);
  });

  it("hides other issues on pause, resume, export and story link, including replays after reassignment", async () => {
    const boss = await admin();
    const editor = await signedIn();
    await prisma.roleGrant.createMany({ data: ["production_operator", "desk_editor"].map((roleKey) => ({
      userId: editor.user.id, roleKey,
    })) });
    async function intake(slug: string, state: "QUEUED" | "PAUSED") {
      const edition = await prisma.edition.create({ data: { title: "अंक", slug } });
      const pdf = await prisma.editionFile.create({
        data: { editionId: edition.id, state: "READY", name: "paper.pdf", size: 90 },
      });
      const quark = await prisma.editionFile.create({
        data: { editionId: edition.id, state: "NEEDS_EXPORT", name: "paper.qxp", size: 90, kind: "QUARK" },
      });
      await prisma.importRun.create({ data: { editionFileId: quark.id, state: "NEEDS_EXPORT" } });
      const run = await prisma.importRun.create({ data: { editionFileId: pdf.id, state } });
      const proof = await prisma.importRun.create({ data: { editionFileId: pdf.id, state: "REVIEW_READY" } });
      const candidate = await prisma.candidate.create({
        data: { runId: proof.id, kind: "STORY", state: "VERIFIED", order: 1,
          blocks: { create: { pageNumber: 1, bbox: [0.1, 0.1, 0.6, 0.7], order: 1, text: "पाठ", role: "BODY" } } },
      });
      return { edition, quark, run, candidate };
    }
    const own = await intake("assigned", "QUEUED");
    const other = await intake("outside", "PAUSED");
    const assignment = await prisma.editionAssignment.create({
      data: { editionId: own.edition.id, userId: editor.user.id, assignedById: boss.user.id },
    });
    const article = await prisma.article.create({ data: { title: "बाजार", slug: "story" } });
    const hidden = await prisma.article.create({ data: { title: "दूसरी खबर", slug: "hidden", editionId: other.edition.id } });
    await prisma.storyAssignment.create({
      data: { articleId: article.id, userId: editor.user.id, assignedById: boss.user.id, role: "EDITOR" },
    });
    const missing = 2_000_000_000;
    const send = (path: string, body: object, key?: string) => {
      const request = app().post(`/api${path}`).set(editor.bearer);
      if (key) request.set("Idempotency-Key", key);
      return request.send(body);
    };
    async function sameAsMissing(path: string, body: object, absentPath: string, absentBody = body, key?: string) {
      const actual = await send(path, body, key);
      const absent = await send(absentPath, absentBody);
      expect(actual.status).toBe(404);
      expect(absent.status).toBe(404);
      expect(actual.body.error).toEqual(absent.body.error);
    }
    const exportBody = (exportForId: number) => ({ name: "export.pdf", size: 90, exportForId });
    const link = (articleId: number) => ({ expectedVersion: 1, articleId });
    const ownUpload = `/editions/${own.edition.id}/files`;
    const ownLink = `/candidates/${own.candidate.id}/link`;
    await sameAsMissing(ownUpload, exportBody(other.quark.id), ownUpload, exportBody(missing));
    await sameAsMissing(ownLink, link(hidden.id), ownLink, link(missing));

    const operations = [
      [`/imports/${own.run.id}/pause`, `/imports/${other.run.id}/pause`, `/imports/${missing}/pause`, {}, {}],
      [`/imports/${own.run.id}/resume`, `/imports/${other.run.id}/resume`, `/imports/${missing}/resume`, {}, {}],
      [ownUpload, `/editions/${other.edition.id}/files`, `/editions/${missing}/files`, exportBody(own.quark.id), exportBody(other.quark.id)],
      [ownLink, `/candidates/${other.candidate.id}/link`, `/candidates/${missing}/link`, link(article.id), link(article.id)],
    ] as const;
    for (const [path, outside, absent, body, outsideBody] of operations) {
      await sameAsMissing(outside, outsideBody, absent);
      expect((await send(path, body, path)).status).toBe(path === ownUpload ? 201 : 200);
    }
    await prisma.editionAssignment.update({ where: { id: assignment.id }, data: { endedAt: clock.now() } });
    for (const [path, , absent, body] of operations) {
      await sameAsMissing(path, body, absent, body, path);
    }
  });

  it("refuses to link a verified candidate to a story in the bin", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "bin" } });
    const file = await prisma.editionFile.create({ data: { editionId: edition.id, name: "paper.pdf", size: 90, state: "READY" } });
    const run = await prisma.importRun.create({ data: { editionFileId: file.id, state: "REVIEW_READY" } });
    const candidate = await prisma.candidate.create({
      data: { runId: run.id, kind: "STORY", state: "VERIFIED", order: 1,
        blocks: { create: { pageNumber: 1, bbox: [0.1, 0.1, 0.6, 0.7], order: 1, text: "पाठ", role: "BODY" } } },
    });
    const article = await prisma.article.create({ data: { title: "बाजार", slug: "binned", deletedAt: clock.now() } });
    const path = `/candidates/${candidate.id}/link`;
    const denied = await post(staff, path, { expectedVersion: candidate.version, articleId: article.id });
    const absent = await post(staff, path, { expectedVersion: candidate.version, articleId: 2_000_000_000 });
    expect(denied.status).toBe(404);
    expect(absent.status).toBe(404);
    expect(denied.body.error).toEqual(absent.body.error);
    expect(await prisma.candidate.findUniqueOrThrow({ where: { id: candidate.id } })).toMatchObject({
      state: "VERIFIED", articleId: null,
    });
    expect(await prisma.articlePageLink.count({ where: { articleId: article.id } })).toBe(0);
  });

  it("edits print labels by version and refuses duplicate labels across scripts", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "labels" } });
    const file = await prisma.editionFile.create({
      data: { editionId: edition.id, name: "paper.pdf", size: 90, state: "READY",
        pages: { create: [{ pageNumber: 1, printLabel: "1" }, { pageNumber: 2 }] } },
    });
    const change = (expectedVersion: number, printLabel: string) => app().patch(`/api/edition-files/${file.id}/page-labels`)
      .set(staff.bearer).send({ expectedVersion, pages: [{ pageNumber: 2, printLabel }] });
    expect((await change(edition.version, "१")).status).toBe(400);
    expect((await change(edition.version, "३")).status).toBe(200);
    expect((await change(edition.version, "४")).status).toBe(409);
    expect(await prisma.editionPage.findFirst({ where: { fileId: file.id, pageNumber: 2 } })).toMatchObject({ printLabel: "३" });
  });

  it("adds a new issue citation to an existing story and preserves the first citation", async () => {
    const staff = await admin();
    const first = await prisma.edition.create({ data: { title: "पहला अंक", slug: "first" } });
    const second = await prisma.edition.create({ data: { title: "दूसरा अंक", slug: "second" } });
    const source = (editionId: number) => prisma.editionFile.create({
      data: { editionId, name: "paper.pdf", size: 90, state: "READY" },
    });
    const older = await source(first.id);
    const newer = await source(second.id);
    const article = await prisma.article.create({
      data: { title: "नगर का बाजार", slug: "market", editionId: first.id,
        pageLinks: { create: { editionFileId: older.id, pageNumber: 1 } } },
    });
    const run = await prisma.importRun.create({ data: { editionFileId: newer.id, state: "REVIEW_READY" } });
    const candidate = await prisma.candidate.create({
      data: { runId: run.id, kind: "STORY", state: "VERIFIED", title: article.title, order: 1,
        blocks: { create: { pageNumber: 2, bbox: [0.1, 0.1, 0.6, 0.7], order: 1, text: "पाठ", role: "BODY" } } },
    });
    expect((await post(staff, `/candidates/${candidate.id}/link`, {
      expectedVersion: candidate.version, articleId: article.id,
    })).body.data).toMatchObject({ state: "LINKED", articleId: article.id });
    expect(await prisma.articlePageLink.findMany({ where: { articleId: article.id }, orderBy: { id: "asc" } }))
      .toMatchObject([{ editionFileId: older.id, pageNumber: 1 }, { editionFileId: newer.id, pageNumber: 2 }]);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).slug).toBe("market");
  });

  it("starts a corrected source on its own run while preserving edited copy and the original page link", async () => {
    const staff = await admin();
    const edition = await prisma.edition.create({ data: { title: "अंक", slug: "corrected" } });
    const source = (name: string) => prisma.editionFile.create({
      data: { editionId: edition.id, name, size: 90, state: "READY", pageCount: 1 },
    });
    const original = await source("first.pdf");
    const run = await prisma.importRun.create({ data: { editionFileId: original.id, state: "REVIEW_READY" } });
    const edit = await prisma.candidate.create({
      data: { runId: run.id, order: 1, title: "सुधारा हुआ शीर्षक" },
    });
    const article = await prisma.article.create({
      data: { title: "सुधारा हुआ शीर्षक", slug: "edited-title", editionId: edition.id,
        pageLinks: { create: { editionFileId: original.id, pageNumber: 1 } } },
    });
    const corrected = await source("corrected.pdf");
    const started = await post(staff, `/edition-files/${corrected.id}/imports`);
    expect(started.status).toBe(201);
    expect(started.body.data.id).not.toBe(run.id);
    expect(await prisma.candidate.findUnique({ where: { id: edit.id } })).toMatchObject({
      title: edit.title, runId: run.id, version: edit.version,
    });
    expect(await prisma.articlePageLink.findFirst({ where: { articleId: article.id } })).toMatchObject({
      pageNumber: 1, editionFileId: original.id, verified: true,
    });
  });
});

it("rejects every edge absent from the intake, import and candidate transition tables", () => {
  function verify<S extends string>(table: Record<S, readonly S[]>) {
    for (const from of Object.keys(table) as S[]) {
      for (const to of Object.keys(table) as S[]) {
        if (table[from].includes(to)) expect(() => assertTransition(table, from, to)).not.toThrow();
        else expect(() => assertTransition(table, from, to)).toThrow(expect.objectContaining({ code: "ILLEGAL_TRANSITION" }));
      }
    }
  }
  verify(FILE_TRANSITIONS);
  verify(RUN_TRANSITIONS);
  verify(CANDIDATE_TRANSITIONS);
});
