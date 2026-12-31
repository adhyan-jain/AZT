import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EntryState, EventState } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { ENTRY_TRANSITIONS } from "@/lib/machines/entry";
import { EVENT_TRANSITIONS } from "@/lib/machines/event";
import { assertTransition } from "@/lib/machines/transition";
import { s3Client } from "@/lib/s3";
import { loadSession } from "@/modules/auth/session";
import { changeEvent, createEvent, exportAttendance, uploadAsset } from "@/modules/events/commands";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

const eventEdges: Record<EventState, EventState[]> = {
  DRAFT: ["PUBLISHED"], PUBLISHED: ["POSTPONED", "CANCELLED", "COMPLETED"],
  POSTPONED: ["PUBLISHED", "CANCELLED"], CANCELLED: [], COMPLETED: [],
};
const entryEdges: Record<EntryState, EntryState[]> = {
  PENDING: ["ACCEPTED", "WAITLISTED", "DECLINED", "WITHDRAWN"],
  ACCEPTED: ["DECLINED", "ATTENDED", "WITHDRAWN"], WAITLISTED: ["ACCEPTED", "DECLINED", "WITHDRAWN"],
  DECLINED: [], ATTENDED: ["WITHDRAWN"], WITHDRAWN: [],
};

function checkEdges<S extends string>(expected: Record<S, S[]>, actual: Record<S, readonly S[]>) {
  const states = Object.keys(expected) as S[];
  expect(Object.keys(actual).sort()).toEqual([...states].sort());
  for (const from of states) {
    for (const to of states) {
      if (expected[from].includes(to)) expect(() => assertTransition(actual, from, to), `${from} → ${to}`).not.toThrow();
      else expect(() => assertTransition(actual, from, to), `${from} → ${to}`)
        .toThrow(expect.objectContaining({ code: "ILLEGAL_TRANSITION" }));
    }
  }
}

describe("events transitions", () => {
  it("enumerates legal and illegal event edges", () => checkEdges(eventEdges, EVENT_TRANSITIONS));
  it("enumerates legal and illegal entry edges", () => checkEdges(entryEdges, ENTRY_TRANSITIONS));
});

const base = {
  kind: "EVENT", title: "मोहल्ले की दौड़", summary: "रविवार की दौड़", venue: "खेल मैदान", address: "परीक्षण नगर",
  organiser: "स्थानीय समिति", body: '<p>सार</p><script>alert("x")</script>', startsAt: "2026-08-30T08:00:00+05:30",
};
const person = {
  participantName: "परीक्षण प्रतिभागी", phone: "+91 9876543210", email: "runner@example.invalid", locality: "परीक्षण इलाका", isMinor: false,
};
const competition = {
  kind: "COMPETITION", ageBands: [{ label: "किशोर", minAge: 10, maxAge: 17 }, { label: "वयस्क", minAge: 18, maxAge: 60 }],
};
const minor = { ...person, isMinor: undefined, dateOfBirth: "2011-05-08" };
const guardian = { guardianName: "परीक्षण अभिभावक", guardianPhone: "9899999999", guardianConsent: true, guardianConsentVersion: "1" };
const root = "/api/admin/events";
type Staff = Awaited<ReturnType<typeof admin>>;
type EventRef = { id: number; slug: string; state: EventState; version: number };
type Credentials = { reference: string; code: string };
const endpoint = (event: EventRef) => `/api/events/${encodeURIComponent(event.slug)}`;

async function create(who: Staff, input: object = {}): Promise<EventRef> {
  const res = await app().post(root).set(who.bearer).send({ ...base, ...input });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
}

async function act(who: Staff, event: EventRef, action: string, changes: object = {}) {
  return app().post(`${root}/${event.id}/actions/${action}`).set(who.bearer).send({ expectedVersion: event.version, ...changes });
}

async function live(who: Staff, input: object = {}): Promise<EventRef> {
  const event = await create(who, input);
  const published = await act(who, event, "publish");
  expect(published.status).toBe(200);
  const open = await act(who, published.body.data, "open");
  expect(open.status, JSON.stringify(open.body)).toBe(200);
  return open.body.data;
}

async function register(event: EventRef, input: object = person) {
  const res = await app().post(`${endpoint(event)}/entries`).send(input);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const { reference, code, state } = res.body.data as Credentials & { state: EntryState };
  const row = await prisma.eventEntry.findUniqueOrThrow({ where: { reference } });
  return { id: row.id, version: row.version, credentials: { reference, code }, state, hash: row.codeHash };
}

const entryChange = (who: Staff, event: EventRef, entry: { id: number; version: number }, action: string, body: object = {}) =>
  app().post(`${root}/${event.id}/entries/${entry.id}/${action}`).set(who.bearer).send({ expectedVersion: entry.version, ...body });

describe("events API", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(clock, "now").mockReturnValue(new Date("2026-08-01T06:00:00Z"));
  });
  afterEach(() => vi.restoreAllMocks());

  it("hides a draft from public list, detail, calendar, media and registration", async () => {
    const boss = await admin();
    const event = await create(boss);
    const asset = await prisma.eventAsset.create({ data: { id: randomUUID(), eventId: event.id, kind: "COVER" } });
    await prisma.event.update({ where: { id: event.id }, data: { coverAssetId: asset.id } });
    for (const period of ["upcoming", "past"]) {
      expect((await app().get(`/api/events?time=${period}`)).body.data).toEqual([]);
    }
    for (const path of ["", "/calendar.ics", `/media/${asset.id}`]) {
      expect((await app().get(endpoint(event) + path)).status).toBe(404);
    }
    expect((await app().post(`${endpoint(event)}/entries`).send(person)).status).toBe(404);
    const receipt = { reference: "AZT-E23456789", code: "not-public" };
    await prisma.eventEntry.create({
      data: {
        ...person, eventId: event.id, reference: receipt.reference, codeHash: sha256(receipt.code),
        identityName: person.participantName,
      },
    });
    for (const action of ["lookup", "withdraw", "consent"]) {
      expect((await app().post(`/api/entries/${action}`).send(receipt)).status).toBe(404);
    }

  });

  it("serializes parallel accepts and reports the next eligible registration without promoting it", async () => {
    const boss = await admin();
    const event = await live(boss, { capacity: 1, waitlistEnabled: true });
    const first = await register(event);
    const second = await register(event, { ...person, participantName: "दूसरा प्रतिभागी" });
    const accepts = await Promise.all([
      entryChange(boss, event, first, "accept"), entryChange(boss, event, second, "accept"),
    ]);
    expect(accepts.map(({ status }) => status).sort()).toEqual([200, 409]);
    const accepted = accepts.find(({ status }) => status === 200)!.body.data;
    const third = await register(event, { ...person, participantName: "तीसरा प्रतिभागी" });
    expect(third.state).toBe("WAITLISTED");
    expect((await app().post("/api/entries/withdraw").send(accepted.id === first.id ? first.credentials : second.credentials)).status).toBe(200);
    const staff = await app().get(`${root}/${event.id}`).set(boss.bearer);
    expect(staff.body.data.nextWaitlisted.id).toBe(third.id);
    expect(staff.body.data.entries.find((entry: { id: number }) => entry.id === third.id).state).toBe("WAITLISTED");
    expect((await entryChange(boss, event, third, "accept")).status).toBe(200);
    expect(await prisma.eventEntry.count({ where: { eventId: event.id, state: "ACCEPTED" } })).toBe(1);
  });

  it("refuses an unconsented minor, duplicate contact, closed and full registrations", async () => {
    const boss = await admin();
    const event = await live(boss, { ...competition, capacity: 1, registrationClosesAt: "2026-08-02T12:00:00Z" });
    const send = (input: object) => app().post(`${endpoint(event)}/entries`).send(input);
    const refused = await send(minor);
    expect(refused.status).toBe(400);
    expect(refused.body.error.details[0].path).toBe("guardianName");
    expect((await send({ ...minor, ...guardian, guardianConsentVersion: "wrong" })).status).toBe(400);
    expect((await send({ ...minor, ...guardian, website: "spam" })).status).toBe(400);
    const accepted = await register(event, { ...minor, ...guardian });
    const duplicate = await send({ ...minor, ...guardian, phone: "+919876543210", email: "other@example.invalid" });
    expect(duplicate.status).toBe(409);
    expect(JSON.stringify(duplicate.body)).not.toContain(accepted.credentials.reference);
    expect((await entryChange(boss, event, accepted, "accept")).status).toBe(200);
    expect((await send({ ...minor, ...guardian, participantName: "जगह चाहने वाला" })).body.error.code).toBe("BLOCKED");
    const closed = await act(boss, event, "close");
    expect(closed.status).toBe(200);
    expect((await send({ ...minor, ...guardian, participantName: "देर से आया" })).body.error.code).toBe("BLOCKED");
    const opened = await act(boss, closed.body.data, "open");
    expect(opened.status).toBe(200);
    vi.mocked(clock.now).mockReturnValue(new Date("2026-08-02T12:00:00Z"));
    expect((await send({ ...minor, ...guardian, participantName: "समय के बाद" })).body.error.messageHi).toContain("समय सीमा");
  });

  it("returns per-entry bulk outcomes and allows a safe change to band capacity", async () => {
    const boss = await admin();
    const event = await live(boss, {
      kind: "COMPETITION", waitlistEnabled: true,
      ageBands: [{ label: "किशोर", minAge: 10, maxAge: 17, capacity: 1 }],
    });
    const first = await register(event, { ...minor, ...guardian });
    const second = await register(event, { ...minor, ...guardian, participantName: "दूसरा धावक" });
    const bulk = await app().post(`${root}/${event.id}/entries/bulk`).set(boss.bearer).send({
      action: "accept",
      items: [first, second].map(({ id, version }) => ({ id, expectedVersion: version })),
    });
    expect(bulk.status).toBe(200);
    expect(bulk.body.data[0]).toMatchObject({ id: first.id, data: { state: "ACCEPTED" } });
    expect(bulk.body.data[1]).toMatchObject({ id: second.id, error: { code: "BLOCKED" } });
    const band = await prisma.ageBand.findFirstOrThrow({ where: { eventId: event.id } });
    const update = await app().patch(`${root}/${event.id}`).set(boss.bearer).send({
      expectedVersion: event.version, ageBands: [{ id: band.id, label: band.label, minAge: 10, maxAge: 17, capacity: 2 }],
    });
    expect(update.status).toBe(200);
    expect((await entryChange(boss, event, second, "accept")).status).toBe(200);
    expect(await prisma.ageBand.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("returns the code once, treats either bad credential equally and keeps private data out of audit and public output", async () => {
    const boss = await admin();
    const event = await live(boss);
    const send = () => app().post(`${endpoint(event)}/entries`).set("Idempotency-Key", "one-time-receipt").send(person);
    const issue = await send();
    expect(issue.status).toBe(201);
    const { reference, code } = issue.body.data as Credentials;
    expect(reference).toMatch(/^AZT-E[23456789A-HJ-NP-Z]{8}$/);
    expect(code).toHaveLength(43);
    const replay = await send();
    expect(replay.status).toBe(409);
    expect(JSON.stringify(replay.body)).not.toContain(code);
    const stored = await prisma.eventEntry.findUniqueOrThrow({ where: { reference } });
    expect(stored.codeHash).not.toBe(code);
    const lookup = (input: Credentials) => app().post("/api/entries/lookup").send(input);
    const badReference = await lookup({ reference: "AZT-E22222222", code });
    const badCode = await lookup({ reference, code: "wrong" });
    expect(badReference.status).toBe(404);
    expect(badReference.body).toEqual(badCode.body);
    const found = await lookup({ reference, code });
    expect(found.body.data).toMatchObject({ state: "PENDING", event: { slug: event.slug } });
    const detail = await app().get(endpoint(event));
    const privateDetail = await app().get(`${root}/${event.id}`).set(boss.bearer);
    const audit = await prisma.auditEvent.findMany({ where: { resourceType: "EventEntry", resourceId: String(stored.id) } });
    const outbox = await prisma.outboxEvent.findMany({ where: { aggregateType: "EventEntry", aggregateId: String(stored.id) } });
    expect(detail.body.data.body).toBe("<p>सार</p>");
    const hiddenValues = [reference, code, stored.codeHash, person.participantName, stored.phone, person.email];
    for (const value of hiddenValues) expect(JSON.stringify([detail.body, found.body, audit, outbox])).not.toContain(value);
    expect(JSON.stringify(privateDetail.body)).not.toContain(stored.codeHash);
    const idempotency = await prisma.idempotencyKey.findFirstOrThrow({ where: { command: "event.entry.register", key: "one-time-receipt" } });
    expect(idempotency.response).toBeNull();
  });

  it("publishes results and gallery independently, reports withheld items and removes consented content immediately", async () => {
    const boss = await admin();
    let event = await live(boss, competition);
    const entrant = await register(event, { ...minor, ...guardian, publishResultConsent: true, publishPhotoConsent: true });
    const held = await register(event, { ...minor, ...guardian, participantName: "सहमति बिना नाम" });
    for (const entry of [entrant, held]) {
      const accepted = await entryChange(boss, event, entry, "accept");
      expect(accepted.status).toBe(200);
      const result = await entryChange(boss, event, accepted.body.data, "result", { resultRank: 1, resultText: "निजी टिप्पणी" });
      expect(result.status).toBe(200);
    }
    const asset = await prisma.eventAsset.create({ data: { id: randomUUID(), eventId: event.id, kind: "GALLERY" } });
    const photo = await app().post(`${root}/${event.id}/photos`).set(boss.bearer).send({
      expectedVersion: event.version, assetId: asset.id, caption: "दौड़", credit: "समिति", altText: "दौड़ का दृश्य",
      entryIds: [entrant.id], order: 1,
    });
    expect(photo.status).toBe(201);
    event = photo.body.data;
    const heldAsset = await prisma.eventAsset.create({ data: { id: randomUUID(), eventId: event.id, kind: "GALLERY" } });
    const heldPhoto = await app().post(`${root}/${event.id}/photos`).set(boss.bearer).send({
      expectedVersion: event.version, assetId: heldAsset.id, caption: "दूसरी तस्वीर", credit: "", altText: "मैदान",
      entryIds: [held.id], order: 2,
    });
    expect(heldPhoto.status).toBe(201);
    event = heldPhoto.body.data;
    const results = await act(boss, event, "approve-results");
    expect(results.body.data.heldBack).toEqual([held.id]);
    const publicDetail = () => app().get(endpoint(event));
    const detail = (await publicDetail()).body.data;
    expect(detail.results).toEqual([{ name: person.participantName, ageBand: "किशोर", rank: 1, locality: person.locality }]);
    expect(detail.gallery).toEqual([]);
    expect(JSON.stringify(detail)).not.toContain(guardian.guardianPhone);
    expect(JSON.stringify(detail)).not.toContain(minor.dateOfBirth);
    expect(JSON.stringify(detail)).not.toContain("निजी टिप्पणी");
    const gallery = await act(boss, results.body.data, "approve-gallery");
    expect(gallery.body.data.heldBack).toEqual([{ photoId: heldPhoto.body.data.photoId, entryIds: [held.id] }]);
    expect((await publicDetail()).body.data.gallery).toHaveLength(1);
    const media = `${endpoint(event)}/media/${asset.id}`;
    vi.spyOn(s3Client, "send").mockResolvedValue({ Body: Readable.from(Buffer.from("photo")), ContentLength: 5 } as never);
    expect((await app().get(media)).status).toBe(200);
    const { guardianConsentAt } = await prisma.eventEntry.findUniqueOrThrow({ where: { id: entrant.id } });
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { guardianConsentAt: null } });
    expect((await publicDetail()).body.data).toMatchObject({ results: [], gallery: [] });
    expect((await app().get(media)).status).toBe(404);
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { guardianConsentAt } });
    const consent = await prisma.eventEntry.findUniqueOrThrow({ where: { id: entrant.id } });
    expect(consent.publicationConsentVersion).toBe("1");
    expect(consent.publicationConsentExpiresAt).toBeInstanceOf(Date);
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { publicationConsentExpiresAt: clock.now() } });
    expect((await publicDetail()).body.data).toMatchObject({ results: [], gallery: [] });
    expect((await app().get(media)).status).toBe(404);
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { publicationConsentExpiresAt: consent.publicationConsentExpiresAt } });
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { publicationConsentVersion: null } });
    expect((await publicDetail()).body.data).toMatchObject({ results: [], gallery: [] });
    expect((await app().get(media)).status).toBe(404);
    await prisma.eventEntry.update({ where: { id: entrant.id }, data: { publicationConsentVersion: consent.publicationConsentVersion } });

    const revoke = await app().post("/api/entries/consent").send({
      ...entrant.credentials, publishResultConsent: false, publishPhotoConsent: false,
    });
    expect(revoke.status).toBe(200);
    expect(await prisma.eventEntry.findUnique({ where: { id: entrant.id } })).toMatchObject({
      resultConsentRevokedAt: expect.any(Date), photoConsentRevokedAt: expect.any(Date),
    });

    expect((await publicDetail()).body.data).toMatchObject({ results: [], gallery: [] });
    expect((await app().get(media)).status).toBe(404);
  });

  it("checks export permissions and neutralizes formulas in an audited UTF-8 CSV", async () => {
    const boss = await admin();
    const event = await live(boss);
    const entry = await register(event, { ...person, participantName: '=HYPERLINK("test")', locality: "@SUM(1)" });
    expect((await entryChange(boss, event, entry, "accept")).status).toBe(200);
    await register(event, { ...person, participantName: "लंबित नाम" });
    const reader = await signedIn();
    const path = `${root}/${event.id}/attendance.csv`;
    expect((await app().get(path).set(reader.bearer)).status).toBe(403);
    await prisma.roleGrant.create({ data: { userId: reader.user.id, roleKey: "analyst" } });
    expect((await app().get(path).set(reader.bearer)).status).toBe(404);
    const csv = await app().get(path).set(boss.bearer);
    expect(csv.status).toBe(200);
    expect(csv.headers["cache-control"]).toContain("no-store");
    expect(csv.text.startsWith("\ufeff")).toBe(true);
    expect(csv.text).toContain('"\'=HYPERLINK(""test"")"');
    expect(csv.text).toContain('"\'@SUM(1)"');
    expect(csv.text).not.toContain("लंबित नाम");
    const audit = await prisma.auditEvent.findMany({ where: { action: "event.attendance.export", resourceId: String(event.id) } });
    expect(audit).toHaveLength(1);
    expect(audit[0].diff).toEqual({ count: 1 });
  });

  it("grants delegated staff only their events and denies a viewer", async () => {
    const boss = await admin();
    const editor = await signedIn();
    const viewer = await signedIn();
    const desk = await signedIn();
    const region = await prisma.region.create({ data: { name: "परीक्षण क्षेत्र", slug: "test-region" } });
    await prisma.roleGrant.createMany({ data: [
      { userId: editor.user.id, roleKey: "events_editor", scopeType: "REGION", scopeId: String(region.id) },
      { userId: editor.user.id, roleKey: "analyst" },
    ] });
    await prisma.roleGrant.create({ data: { userId: desk.user.id, roleKey: "desk_editor" } });
    const own = await create(editor, { regionIds: [region.id] });
    const other = await create(desk);
    const allowed = await app().get(root).set(editor.bearer);
    expect(allowed.body.data.map(({ id }: { id: number }) => id)).toEqual([own.id]);
    expect((await act(editor, other, "publish")).status).toBe(404);
    const publish = () => app().post(`${root}/${own.id}/actions/publish`).set(editor.bearer)
      .set("Idempotency-Key", "editor-publish").send({ expectedVersion: own.version });
    expect((await publish()).status).toBe(200);
    await prisma.roleGrant.deleteMany({ where: { userId: editor.user.id, roleKey: "events_editor" } });
    expect((await publish()).status).toBe(404);
    expect((await app().post(root).set(viewer.bearer).send(base)).status).toBe(403);
    expect((await app().get(`${root}/${own.id}`).set(viewer.bearer)).status).toBe(403);
    await prisma.roleGrant.create({ data: { userId: viewer.user.id, roleKey: "analyst" } });
    expect((await app().get(`${root}/${own.id}`).set(viewer.bearer)).status).toBe(404);
    expect((await app().get(`${root}/${other.id}`).set(boss.bearer)).status).toBe(200);
  });

  it("rechecks the live event scope and session inside writes, replays and exports", async () => {
    const editor = await signedIn();
    const region = await prisma.region.create({ data: { name: "परीक्षण क्षेत्र", slug: "test-region" } });
    const grant = await prisma.roleGrant.create({
      data: { userId: editor.user.id, roleKey: "events_editor", scopeType: "REGION", scopeId: String(region.id) },
    });
    const session = (await loadSession(editor.token))!;
    const context = (idempotencyKey: string) => ({ idempotencyKey, correlationId: randomUUID() });
    const createCtx = context("create");
    const publishCtx = context("publish");
    const exportCtx = context("export");
    const input = { ...base, regionIds: [region.id] };
    const event = await createEvent(session, input, createCtx);
    expect(await createEvent(session, input, createCtx)).toEqual(event);
    const publish = (ctx = publishCtx) => changeEvent(session, event.id, "publish", { expectedVersion: event.version }, ctx);
    const published = await publish();
    expect(await publish()).toEqual(published);
    await expect(exportAttendance(session, event.id, exportCtx)).resolves.toContain("नाम");
    await expect(exportAttendance(session, event.id, exportCtx)).rejects.toMatchObject({ code: "CONFLICT" });
    await prisma.roleGrant.update({ where: { id: grant.id }, data: { revokedAt: clock.now() } });
    await expect(createEvent(session, input, createCtx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(publish()).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(publish(context("new-publish"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(exportAttendance(session, event.id, exportCtx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(exportAttendance(session, event.id, context("new-export"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await prisma.user.update({ where: { id: editor.user.id }, data: { status: "SUSPENDED" } });
    await expect(publish()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(await prisma.auditEvent.count({ where: { resourceType: "Event", resourceId: String(event.id) } })).toBe(3);
    const storedExport = await prisma.idempotencyKey.findFirstOrThrow({ where: { key: "export", actorId: editor.user.id } });
    expect(storedExport.response).toBeNull();
  });

  it("rechecks media permission before returning a replay and after writing photo bytes", async () => {
    const boss = await admin();
    const editor = await signedIn();
    const event = await create(boss);
    await prisma.roleGrant.create({ data: { userId: editor.user.id, permission: "event.manage" } });
    const media = await prisma.roleGrant.create({ data: { userId: editor.user.id, permission: "media.upload" } });
    const session = (await loadSession(editor.token))!;
    const ctx = { idempotencyKey: "photo", correlationId: randomUUID() };
    const bytes = Buffer.from("test image");
    const send = vi.spyOn(s3Client, "send").mockResolvedValue({} as never);
    const asset = await uploadAsset(session, event.id, "COVER", bytes, ctx);
    expect(await uploadAsset(session, event.id, "COVER", bytes, ctx)).toEqual(asset);
    await prisma.roleGrant.update({ where: { id: media.id }, data: { revokedAt: clock.now() } });
    await expect(uploadAsset(session, event.id, "COVER", bytes, ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(send).toHaveBeenCalledTimes(1);

    await prisma.roleGrant.update({ where: { id: media.id }, data: { revokedAt: null } });
    send.mockImplementationOnce(async () => {
      await prisma.session.update({ where: { id: editor.sessionId }, data: { revokedAt: clock.now() } });
      return {} as never;
    });
    await expect(uploadAsset(session, event.id, "GALLERY", bytes, { ...ctx, idempotencyKey: "gallery" }))
      .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(send.mock.calls[1][0]).toBeInstanceOf(PutObjectCommand);
    expect(send.mock.calls[2][0]).toBeInstanceOf(DeleteObjectCommand);
    expect(await prisma.eventAsset.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("shares receipt failures across endpoints and client IPs by normalized reference", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    try {
      const reference = "AZT-E23456789";
      for (let i = 0; i < 10; i++) {
        const action = ["lookup", "withdraw", "consent"][i % 3];
        const res = await app().post(`/api/entries/${action}`).set("X-Forwarded-For", `192.0.2.${i + 1}`)
          .send({ reference: ` ${reference.toLowerCase()} `, code: "incorrect" });
        expect(res.status).toBe(404);
      }
      const fromNewIp = (reference: string) => app().post("/api/entries/lookup").set("X-Forwarded-For", "192.0.2.15")
        .send({ reference, code: "incorrect" });
      expect((await fromNewIp(reference)).status).toBe(429);
      expect((await fromNewIp("AZT-E2345678A")).status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the slug on reschedule, audits the previous date and refuses deletion once entries exist", async () => {
    const boss = await admin();
    const event = await live(boss);
    await register(event);
    expect((await act(boss, event, "delete")).body.error.messageHi).toContain("पंजीकरण");
    const postponed = await act(boss, event, "postpone", { reason: "बारिश" });
    expect(postponed.body.data.state).toBe("POSTPONED");
    const moved = await act(boss, postponed.body.data, "reschedule", {
      startsAt: "2026-09-02T12:00:00Z", endsAt: null, allDay: false, reason: "नई तारीख तय है",
    });
    expect(moved.body.data.slug).toBe(event.slug);
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { resourceId: String(event.id), action: "event.reschedule" } });
    expect(audit.diff).toMatchObject({ previousStartsAt: new Date(base.startsAt).toISOString() });
    const cancelled = await act(boss, moved.body.data, "cancel", { reason: "मैदान बंद है" });
    const file = await app().get(`${endpoint(event)}/calendar.ics`);
    expect(file.text).toContain("STATUS:CANCELLED");
    expect(file.text).toContain(`SEQUENCE:${cancelled.body.data.version}`);
  });
});
