import { Readable } from "node:stream";
import { CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubmissionState } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { SUBMISSION_TRANSITIONS } from "@/lib/machines/submission";
import { assertTransition } from "@/lib/machines/transition";
import { s3Client } from "@/lib/s3";
import { eraseSubmissionFiles } from "@/modules/submissions/jobs";
import type { RoleKey } from "@/policy";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

const allowed: Record<SubmissionState, string> = {
  RECEIVED: "SCREENING DUPLICATE SPAM WITHDRAWN",
  SCREENING: "ASSIGNED NEEDS_DETAILS DUPLICATE SPAM REJECTED WITHDRAWN",
  ASSIGNED: "VERIFYING NEEDS_DETAILS DUPLICATE SPAM REJECTED WITHDRAWN",
  VERIFYING: "NEEDS_DETAILS CONVERTED RESOLVED DUPLICATE SPAM REJECTED WITHDRAWN",
  NEEDS_DETAILS: "SCREENING ASSIGNED VERIFYING DUPLICATE SPAM REJECTED WITHDRAWN",
  CONVERTED: "SCREENING",
  RESOLVED: "SCREENING",
  DUPLICATE: "SCREENING",
  SPAM: "SCREENING",
  REJECTED: "SCREENING",
  WITHDRAWN: "SCREENING",
};

describe("submission state machine", () => {
  it.each(Object.values(SubmissionState))("checks every destination from %s", (from) => {
    for (const to of Object.values(SubmissionState)) {
      const move = () => assertTransition(SUBMISSION_TRANSITIONS, from, to);
      if (allowed[from].split(" ").includes(to)) expect(move).not.toThrow();
      else expect(move).toThrow(expect.objectContaining({ code: "ILLEGAL_TRANSITION" }));
    }
  });
});

const publicPath = "/api/submissions";
const staffPath = "/api/admin/submissions";
const name = "उदाहरण पाठक";
const phone = "9876501234";
const email = "example-reader@example.invalid";

function form(fields: Record<string, string> = {}, server = app()) {
  const req = server.post(publicPath);
  for (const [key, value] of Object.entries({
    kind: "NEWS", name, phone, email, title: "पुस्तक मेला", body: "पुस्तक मेले में स्थानीय पुस्तकों की प्रदर्शनी लगी।",
    consent: "true", contactPermission: "true", startedAt: String(clock.now().getTime() - 5000), ...fields,
  })) req.field(key, value);
  return req;
}

type Staff = Awaited<ReturnType<typeof admin>>;
const get = (who: Staff, url = "") => app().get(staffPath + url).set(who.bearer);
const post = (who: Staff, item: { id: number; version: number }, action: string, body = {}) =>
  app().post(`${staffPath}/${item.id}/${action}`).set(who.bearer).send({ expectedVersion: item.version, ...body });

async function receive(req = form()) {
  const res = await req;
  expect(res.status, JSON.stringify(res.body.error ?? "")).toBe(201);
  const { reference, followUpCode } = res.body.data as { reference: string; followUpCode: string };
  const item = await prisma.submission.findUniqueOrThrow({ where: { reference } });
  return { item, credentials: { reference, code: followUpCode } };
}

async function editor(roleKey: RoleKey) {
  const staff = await signedIn();
  await prisma.roleGrant.create({ data: { userId: staff.user.id, roleKey } });
  return staff;
}

function memoryStorage(beforeCopy?: () => Promise<void>) {
  const files = new Map<string, Buffer>();
  vi.spyOn(s3Client, "send").mockImplementation((async (command: unknown) => {
    if (command instanceof PutObjectCommand) {
      const chunks = [];
      for await (const chunk of command.input.Body as Readable) chunks.push(Buffer.from(chunk));
      files.set(command.input.Key!, Buffer.concat(chunks));
      return {};
    }
    if (command instanceof DeleteObjectsCommand) {
      command.input.Delete?.Objects?.forEach(({ Key }) => files.delete(Key!));
      return {};
    }
    if (command instanceof CopyObjectCommand) {
      await beforeCopy?.();
      const key = command.input.CopySource!.slice(command.input.CopySource!.indexOf("/") + 1);
      files.set(command.input.Key!, Buffer.from(files.get(key)!));
      return {};
    }
    if (command instanceof GetObjectCommand) {
      const bytes = files.get(command.input.Key!);
      if (!bytes) throw Object.assign(new Error("Missing"), { name: "NoSuchKey" });
      return { Body: Readable.from([bytes]), ContentLength: bytes.length };
    }
    throw new Error("Unexpected storage command");
  }) as typeof s3Client.send);
  return files;
}

const picture = () => sharp({
  create: { width: 20, height: 20, channels: 3, background: "#987620" },
}).withExif({ IFD0: { Artist: "Private creator" } }).jpeg().toBuffer();

async function advance(who: Staff, item: { id: number; version: number }, next: string, data = {}) {
  const response = await post(who, item, next, data);
  expect(response.status, JSON.stringify(response.body.error ?? "")).toBe(200);
  return response.body.data as { id: number; version: number; state: SubmissionState; convertedArticleId: number | null };
}

describe("submissions API", () => {
  beforeEach(resetDb);
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it("returns a one-time code and exposes only status and the sender thread", async () => {
    const who = await admin();
    const startedAt = String(clock.now().getTime() - 5000);
    const req = () => form({ startedAt }).set("Idempotency-Key", "send-once");
    const { item, credentials } = await receive(req());
    expect(credentials.reference).toMatch(/^AZT-[A-HJ-NP-Z2-9]{8}$/);
    expect(item.followUpHash).toBe(sha256(credentials.code));
    const replay = await req();
    expect(replay.status).toBe(409);
    expect(replay.text).not.toContain(credentials.code);
    expect(await prisma.submission.count()).toBe(1);

    const screen = await advance(who, item, "transition", { state: "SCREENING" });
    const note = await advance(who, screen, "note", { text: "निजी डेस्क टिप्पणी" });
    const question = await advance(who, note, "request-details", { text: "समय की पुष्टि करें।" });
    expect(question.state).toBe("NEEDS_DETAILS");
    expect((await app().post(`${publicPath}/reply`).send({ ...credentials, text: "शाम पाँच बजे।" })).status).toBe(200);
    const lookup = await app().post(`${publicPath}/lookup`).send(credentials);
    expect(lookup.headers["cache-control"]).toBe("private, no-store");
    expect(Object.keys(lookup.body.data).sort()).toEqual(["messages", "state"]);
    expect(lookup.body.data.messages).toEqual([
      { direction: "TO_SENDER", text: "समय की पुष्टि करें।", createdAt: expect.any(String) },
      { direction: "FROM_SENDER", text: "शाम पाँच बजे।", createdAt: expect.any(String) },
    ]);
    for (const secret of [phone, email, name, item.body, credentials.code, "निजी डेस्क टिप्पणी"]) {
      expect(lookup.text).not.toContain(secret);
    }
    for (const action of ["lookup", "reply", "withdraw"]) {
      const wrongCode = await app().post(`${publicPath}/${action}`).send({ ...credentials, code: "guess" });
      const wrongReference = await app().post(`${publicPath}/${action}`).send({ ...credentials, reference: "AZT-22222222" });
      expect(wrongCode.status).toBe(404);
      expect(wrongReference.body).toEqual(wrongCode.body);
    }
    const withdrawn = await app().post(`${publicPath}/withdraw`).send(credentials);
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.state).toBe("वापस लिया");
  });

  it("marks early and honeypot forms as spam and serializes matching submissions", async () => {
    expect((await receive(form({ startedAt: String(clock.now().getTime()) }))).item.state).toBe("SPAM");
    expect((await receive(form({ website: "filled" }))).item.state).toBe("SPAM");
    const both = await Promise.all([receive(form()), receive(form())]);
    const base = both.find(({ item }) => item.state === "RECEIVED")!.item;
    expect(both.find(({ item }) => item.state === "DUPLICATE")!.item.duplicateOfId).toBe(base.id);
  });

  it("separates sales, intake, and assigned desk access on reads and writes", async () => {
    const [owner, intake, sales, desk, viewer] = await Promise.all([admin(), editor("intake_editor"), editor("sales"), editor("desk_editor"), signedIn()]);
    const news = (await receive()).item;
    const ad = (await receive(form({ kind: "ADVERTISING", title: "विज्ञापन के लिए", body: "आधा पृष्ठ" }))).item;
    expect((await get(viewer)).status).toBe(403);
    expect((await get(intake)).body.data.map((row: { id: number }) => row.id)).toEqual([news.id]);
    expect((await get(sales)).body.data.map((row: { id: number }) => row.id)).toEqual([ad.id]);
    expect((await get(owner, "?limit=1")).body.total).toBe(2);
    expect((await get(owner, "?kind=ADVERTISING&state=RECEIVED&q=आधा")).body.total).toBe(1);
    expect((await get(desk)).body.data).toEqual([]);
    expect((await get(intake, `/${ad.id}`)).status).toBe(404);
    expect((await get(sales, `/${news.id}`)).status).toBe(404);
    expect((await post(sales, news, "note", { text: "टिप्पणी" })).status).toBe(404);
    expect((await post(sales, ad, "redact", { reason: "अनुरोध" })).status).toBe(403);
    const screening = await advance(intake, news, "transition", { state: "SCREENING" });
    expect((await post(intake, screening, "transition", { state: "VERIFYING" })).status).toBe(409);
    const assigned = await advance(intake, screening, "assign", { assignedToId: desk.user.id });
    expect((await get(desk, `/${news.id}`)).status).toBe(200);
    expect((await get(intake, `?assignee=${desk.user.id}`)).body.total).toBe(1);
    expect((await advance(desk, assigned, "transition", { state: "VERIFYING" })).state).toBe("VERIFYING");
  });

  it("checks the uploaded bytes, re-encodes pictures and serves attachments only to authorized staff", async () => {
    const files = memoryStorage();
    const who = await admin();
    const sales = await editor("sales");
    const badPhoto = await form({ photoPermission: "true" }).attach("photos", Buffer.from("<svg>"), { filename: "fake.png", contentType: "image/png" });
    expect(badPhoto.status).toBe(400);
    const badAudio = await form().attach("voice", Buffer.from("<html>"), { filename: "fake.mp3", contentType: "audio/mpeg" });
    expect(badAudio.status).toBe(400);
    const badClip = await form().attach("clip", Buffer.from("GIF89a"), { filename: "fake.mp4", contentType: "video/mp4" });
    expect(badClip.status).toBe(400);
    expect(files.size).toBe(0);

    const wav = Buffer.alloc(44);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36, 4);
    wav.write("WAVEfmt ", 8);
    const { item, credentials } = await receive(form({ photoPermission: "true" })
      .attach("photos", await picture(), "picture.jpg").attach("voice", wav, "voice.wav"));
    const rows = await prisma.submissionAttachment.findMany({ where: { submissionId: item.id }, orderBy: { id: "asc" } });
    const photo = rows.find((row) => row.contentType === "image/webp")!;
    const voice = rows.find((row) => row.contentType === "audio/wav")!;
    const metadata = await sharp(files.get(photo.storageKey)!).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.exif).toBeUndefined();
    const path = `/${item.id}/attachments/`;
    expect((await app().get(staffPath + path + photo.id)).status).toBe(401);
    expect((await get(sales, path + photo.id)).status).toBe(404);
    const image = await get(who, path + photo.id);
    expect(image.status).toBe(200);
    expect(image.headers["cache-control"]).toBe("private, no-store");
    expect(image.headers["x-content-type-options"]).toBe("nosniff");
    const audio = await get(who, path + voice.id);
    expect(audio.status).toBe(200);
    expect(audio.headers["content-disposition"]).toMatch(/^attachment/);
    expect(audio.headers["content-type"]).toBe("audio/wav");
    expect((await get(who, `/${item.id}`)).text).not.toContain(photo.storageKey);
    expect((await app().post(`${publicPath}/lookup`).send(credentials)).text).not.toContain(photo.storageKey);
  });

  it("creates one unpublished draft with clean photos and no contact information", async () => {
    const storage = memoryStorage();
    const who = await editor("intake_editor");
    const { item, credentials } = await receive(form({ photoPermission: "true", title: `पुस्तक मेला ${name}`, body: `कार्यक्रम में नई किताबें। ${email} और ${phone}` })
      .attach("photos", await picture(), "picture.jpg").attach("photos", await picture(), "another.jpg"));
    const screened = await advance(who, item, "transition", { state: "SCREENING" });
    const assigned = await advance(who, screened, "assign", { assignedToId: who.user.id });
    const verified = await advance(who, assigned, "transition", { state: "VERIFYING" });
    const results = await Promise.all([post(who, verified, "convert"), post(who, verified, "convert")]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const draft = await prisma.article.findUniqueOrThrow({
      where: { id: results.find(({ status }) => status === 200)!.body.data.convertedArticleId },
      include: { workingRevision: true },
    });
    expect(draft.publication).toBe("UNRELEASED");
    expect(draft.liveRevisionId).toBeNull();
    expect(draft.workingRevision).toMatchObject({ state: "DRAFT", author: null, featuredImage: expect.stringMatching(/^\/api\/media\//) });
    expect(draft.workingRevision?.content).toMatch(/<img src="\/api\/media\//);
    expect([...storage.keys()].filter((key) => key.startsWith("media/"))).toHaveLength(2);
    const audit = await prisma.auditEvent.findMany({ where: { resourceType: "Submission", resourceId: String(item.id) } });
    const outbox = await prisma.outboxEvent.findMany({ where: { aggregateType: "Submission", aggregateId: String(item.id) } });
    const text = JSON.stringify([draft, audit, outbox]);
    for (const secret of [phone, email, name, credentials.code, item.followUpHash]) expect(text).not.toContain(secret);
    const current = await prisma.submission.findUniqueOrThrow({ where: { id: item.id } });
    const reopened = await advance(who, current, "reopen", { reason: "फिर जाँच करें" });
    const reassigned = await advance(who, reopened, "assign", { assignedToId: who.user.id });
    const verifying = await advance(who, reassigned, "transition", { state: "VERIFYING" });
    expect((await post(who, verifying, "convert")).status).toBe(409);
    expect(await prisma.article.count()).toBe(1);
  });

  it.each([
    { change: { status: "SUSPENDED" }, status: 401 },
    { change: { role: "VIEWER" }, status: 404 },
  ] as const)("rejects conversion if staff access changes during photo copying ($status)", async ({ change, status }) => {
    const who = await admin();
    const storage = memoryStorage(async () => {
      await prisma.user.update({ where: { id: who.user.id }, data: change });
    });
    const { item } = await receive(form({ photoPermission: "true" }).attach("photos", await picture(), "picture.jpg"));
    const screened = await advance(who, item, "transition", { state: "SCREENING" });
    const assigned = await advance(who, screened, "assign", { assignedToId: who.user.id });
    const verified = await advance(who, assigned, "transition", { state: "VERIFYING" });

    expect((await post(who, verified, "convert")).status).toBe(status);
    expect(await prisma.article.count()).toBe(0);
    expect(await prisma.submission.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({
      state: "VERIFYING", version: verified.version, convertedArticleId: null,
    });
    expect([...storage.keys()].filter((key) => key.startsWith("media/"))).toHaveLength(0);
  });

  it("retains duplicate lineage, requires close reasons and redacts without changing the receipt", async () => {
    const storage = memoryStorage();
    const who = await editor("intake_editor");
    const base = (await receive()).item;
    const { item, credentials } = await receive(form({ body: `जानकारी ${email}`, photoPermission: "true" }).attach("photos", await picture(), "image.jpg"));
    const screened = await advance(who, item, "transition", { state: "SCREENING" });
    expect((await post(who, screened, "transition", { state: "REJECTED" })).status).toBe(400);
    const duplicate = await advance(who, screened, "duplicate", { reference: base.reference, reason: "एक ही सूचना" });
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: item.id } })).duplicateOfId).toBe(base.id);
    expect((await post(who, duplicate, "redact")).status).toBe(400);
    await advance(who, duplicate, "redact", { reason: `पाठक का अनुरोध ${phone}` });
    const record = await prisma.submission.findUniqueOrThrow({ where: { id: item.id }, include: { attachments: true, messages: true } });
    expect(record).toMatchObject({ name: null, phone: null, email: null, attachments: [], state: "DUPLICATE", reference: item.reference, redactedAt: expect.any(Date) });
    expect(JSON.stringify(record)).not.toContain(phone);
    expect(JSON.stringify(record)).not.toContain(email);
    expect((await get(who, `/${item.id}`)).status).toBe(200);
    expect((await app().post(`${publicPath}/lookup`).send(credentials)).status).toBe(200);
    await eraseSubmissionFiles("test");
    expect(storage.size).toBe(0);
  });

  it("shares intake and follow-up limits across app instances, per IP and time window", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    const server = app();
    const secondServer = app();
    const hour = 60 * 60_000;
    const now = Math.floor(clock.now().getTime() / hour) * hour + 60_000;
    const time = vi.spyOn(clock, "now").mockReturnValue(new Date(now));
    for (let attempt = 0; attempt < 6; attempt++) expect((await form({}, server)).status).toBe(201);
    expect((await form({}, secondServer)).status).toBe(429);
    expect((await form({}, secondServer).set("X-Forwarded-For", "192.0.2.7")).status).toBe(201);
    const guess = (client: typeof server, action: string) =>
      client.post(`${publicPath}/${action}`).send({ reference: "AZT-33333333", code: "guess" });
    for (let attempt = 0; attempt < 9; attempt++) expect((await guess(server, "lookup")).status).toBe(404);
    expect((await guess(secondServer, "reply")).status).toBe(404);
    expect((await guess(secondServer, "withdraw")).status).toBe(429);
    time.mockReturnValue(new Date(now + 15 * 60_000));
    expect((await guess(server, "lookup")).status).toBe(404);
    expect((await form({}, server)).status).toBe(429);
    time.mockReturnValue(new Date(now + hour));
    expect((await form({}, server)).status).toBe(201);
  });
});
