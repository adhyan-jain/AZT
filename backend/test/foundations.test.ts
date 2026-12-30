import sharp from "sharp";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { s3Bucket, s3Client } from "@/lib/s3";
import { admin, app, makeUser, prisma, resetDb } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

describe("audit log", () => {
  it("cannot be updated, deleted or truncated", async () => {
    const row = await prisma.auditEvent.create({
      data: { actorType: "system", action: "test", resourceType: "Test" },
    });
    await expect(prisma.auditEvent.update({ where: { id: row.id }, data: { action: "x" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditEvent.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`TRUNCATE "AuditEvent"`)).rejects.toThrow(/append-only/);
    expect(await prisma.auditEvent.findUnique({ where: { id: row.id } })).toEqual(row);
  });
});

describe("database constraints", () => {
  it("a grant has exactly one subject and a paired scope", async () => {
    const { id: userId } = await makeUser();
    for (const data of [
      {},
      { roleKey: "analyst", permission: "audit.read" },
      { roleKey: "analyst", scopeType: "REGION" as const },
      { roleKey: "analyst", scopeId: "3" },
    ]) {
      await expect(prisma.roleGrant.create({ data: { userId, ...data } })).rejects.toThrow(/RoleGrant_/);
    }
  });

  it("a job can be inserted and claimed with plain SQL, once per dedupe key", async () => {
    const insert = () =>
      prisma.$executeRaw`INSERT INTO "Job" (type, "dedupeKey") VALUES ('ocr', 'file-1') ON CONFLICT ("dedupeKey") DO NOTHING`;
    expect(await insert()).toBe(1);
    expect(await insert()).toBe(0);
    const claimed = await prisma.$queryRaw<{ status: string }[]>`
      SELECT status::text, attempts, payload FROM "Job"
      WHERE status = 'QUEUED' AND "runAfter" <= now() AT TIME ZONE 'utc' FOR UPDATE SKIP LOCKED`;
    expect(claimed).toEqual([{ status: "QUEUED", attempts: 0, payload: {} }]);
  });
});

describe("errors and uploads", () => {
  it("uses the documented error shape", async () => {
    const res = await app().get("/api/articles/missing");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: "NOT_FOUND", message: "Article not found", messageHi: expect.any(String) });
    const boss = await admin();
    const create = () => app().post("/api/regions").set(boss.bearer).send({ name: "Delhi" });
    expect((await create()).status).toBe(201);
    expect((await create()).body.error.code).toBe("CONFLICT");
  });

  it("does not crash on a bad query string", async () => {
    expect((await app().get("/api/articles?skip=abc")).body.error.code).toBeDefined();
  });

  it("limits how many articles one request can ask for", async () => {
    await prisma.article.createMany({
      data: Array.from({ length: 101 }, (_, n) => ({ title: `खबर ${n}`, slug: `khabar-${n}`, isPublished: true })),
    });
    for (const query of ["limit=1000", "take=1000"]) {
      const res = await app().get(`/api/articles?${query}`);
      expect([res.body.data.length, res.body.limit, res.body.total], query).toEqual([100, 100, 101]);
    }
    for (const query of ["skip=-1", "take=-5", "limit=-1", "page=-1", "take=abc", "limit=abc", "take=1&take=2"]) {
      expect((await app().get(`/api/articles?${query}`)).status, query).toBe(400);
    }
  });

  it("stores only directory PDFs through the old upload route", async () => {
    const boss = await admin();
    const send = (query: string, body: string, name = "private-name.pdf", type = "application/pdf") =>
      app().post(`/api/upload/pdf${query}`).set(boss.bearer).attach("file", Buffer.from(body), { filename: name, contentType: type });
    const log = vi.spyOn(console, "log");

    for (const query of ["", "?folder=epaper", "?batchId=abc"]) {
      expect((await send(query, "%PDF-1.7 x")).body.error.code, query).toBe("VALIDATION");
    }
    expect((await send("?folder=directory", "<html>not a pdf")).body.error.code).toBe("VALIDATION");

    const res = await send("?folder=directory&batchId=../Epaper", "%PDF-1.7 x");
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/\/Directory\/\d+-[0-9a-f]{8}\.pdf$/);
    const key = `Directory/${res.body.url.split("/Directory/")[1]}`;
    const head = await s3Client.send(new HeadObjectCommand({ Bucket: s3Bucket, Key: key }));
    expect(head.ContentType).toBe("application/pdf");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-name");
  });

  it("uploads an image to the local object store", async () => {
    const boss = await admin();
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#c00" } }).png().toBuffer();
    const res = await app()
      .post("/api/upload/image")
      .set(boss.bearer)
      .attach("file", png, { filename: "a.png", contentType: "image/png" });
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/api\/media\/[0-9a-f-]{36}\.webp$/);
    expect((await app().get(res.body.url).set(boss.bearer)).headers["content-type"]).toBe("image/webp");
  });
});
