import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { runOperations } from "@/modules/operations/jobs";
import { retentionImpact } from "@/modules/operations/retention";
import { admin, app, prisma, resetDb } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

it("counts eligible records without writing, and removes only expired personal data", async () => {
  vi.spyOn(clock, "now").mockReturnValue(new Date("2026-12-31T18:30:00Z"));
  const boss = await admin();
  const old = new Date("2026-09-01T00:00:00Z");
  const input = { kind: "NEWS" as const, followUpHash: "invented", name: "नाम", email: "sender@example.invalid",
    title: "संदेश", body: "निजी जानकारी", consentAt: old, consentText: "1", textHash: "invented" };
  const closed = await prisma.submission.create({ data: { ...input, reference: "old", state: "RESOLVED", createdAt: old, updatedAt: old } });
  await prisma.submissionMessage.create({ data: { submissionId: closed.id, direction: "INTERNAL", text: input.body } });
  const open = await prisma.submission.create({ data: { ...input, reference: "open", createdAt: old, updatedAt: old } });
  const event = await prisma.event.create({ data: { title: "कार्यक्रम", slug: "retention-test", kind: "EVENT", state: "COMPLETED",
    startsAt: new Date("2026-11-28"), endsAt: new Date("2026-11-28"), updatedAt: new Date("2026-11-29"), summary: "", body: "", venue: "", address: "", organiser: "", rules: "" } });
  const entry = { eventId: event.id, codeHash: "invented", participantName: "नाम", identityName: "नाम", locality: "क्षेत्र",
    state: "ATTENDED" as const, email: "entry@example.invalid", publishResultConsentAt: old };
  const adult = await prisma.eventEntry.create({ data: { ...entry, isMinor: false, reference: "adult" } });
  const minor = await prisma.eventEntry.create({ data: { ...entry, isMinor: true, reference: "minor", guardianName: "नाम",
    guardianPhone: "1234567890", guardianConsentAt: old, guardianConsentVersion: "1", resultCleared: true, resultRank: 1 } });
  const counts = { submissions: 1, entries: 0, minors: 1 };
  expect(await retentionImpact(prisma)).toEqual(counts);
  expect((await app().get("/api/admin/operations/retention").set(boss.bearer)).body.data).toEqual(counts);
  expect(await prisma.submissionMessage.count()).toBe(1);
  expect(await prisma.eventEntry.findUnique({ where: { id: minor.id } })).toMatchObject({ redactedAt: null });

  await prisma.job.create({ data: { type: "privacy.retention", dedupeKey: "test-retention", runAfter: clock.now() } });
  await runOperations("retention-test", false);
  expect(await retentionImpact(prisma)).toEqual({ submissions: 0, entries: 0, minors: 0 });
  expect(await prisma.submission.findUnique({ where: { id: closed.id } })).toMatchObject({ body: "", name: null, email: null, version: 2 });
  expect(await prisma.submissionMessage.count()).toBe(0);
  expect(await prisma.submission.findUnique({ where: { id: open.id } })).toMatchObject({ redactedAt: null, email: input.email });
  expect(await prisma.eventEntry.findUnique({ where: { id: minor.id } })).toMatchObject({ participantName: "", guardianPhone: null,
    publishResultConsentAt: null, resultCleared: false, version: 2 });
  expect(await prisma.eventEntry.findUnique({ where: { id: adult.id } })).toMatchObject({ redactedAt: null, email: entry.email });
});
