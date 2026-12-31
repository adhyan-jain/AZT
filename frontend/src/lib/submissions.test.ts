import assert from "node:assert/strict";
import { test } from "node:test";
import { correctionSlug, savedDraft, validateSubmission } from "./submissions.ts";

const valid = { name: "पाठक", email: "reader@example.invalid", title: "मेला", body: "मेले की जानकारी", consent: "true" };

test("accepts either contact method and ties missing and invalid information to fields", () => {
  assert.deepEqual(validateSubmission("NEWS", valid, {}), {});
  assert.deepEqual(validateSubmission("NEWS", { ...valid, email: "", phone: "9876501234" }, {}), {});
  const errors = validateSubmission("NEWS", { ...valid, name: "", email: "wrong", phone: "98765", consent: "" }, {});
  assert.deepEqual(Object.keys(errors), ["name", "phone", "email", "consent"]);
  assert.ok(validateSubmission("NEWS", { ...valid, email: "", whatsappOk: "true" }, {}).whatsappOk);
});

test("validates event, correction, advertising and listing fields", () => {
  assert.ok(validateSubmission("EVENT", valid, {}).locality);
  assert.deepEqual(validateSubmission("EVENT", { ...valid, locality: "जनकपुरी" }, {}), {});
  const correction = validateSubmission("CORRECTION", { ...valid, correctionKind: "नाम या पद", page: "-1" }, {});
  assert.ok(correction.page);
  assert.ok(correction.printed);
  assert.ok(validateSubmission("ADVERTISING", valid, {}).adSize);
  assert.ok(validateSubmission("LISTING", valid, {}).listingReference);
  assert.equal(correctionSlug("https://allzonetimes.com/articles/%E0%A4%96%E0%A4%AC%E0%A4%B0?ref=more"), "खबर");
  assert.equal(correctionSlug("https://example.invalid/about"), "");
});

test("checks attachment sizes, counts, types and photo permission", () => {
  const photo = { name: "photo.webp", size: 10 * 1024 * 1024 };
  assert.ok(validateSubmission("NEWS", valid, { photos: [photo] }).photoPermission);
  const permitted = { ...valid, photoPermission: "true" };
  assert.deepEqual(validateSubmission("NEWS", permitted, { photos: [photo] }), {});
  const errors = validateSubmission("NEWS", permitted, {
    photos: Array(7).fill(photo), voice: [{ name: "voice.wav", size: 25 * 1024 * 1024 + 1 }], clip: [{ name: "clip.svg", size: 100 }],
  });
  assert.deepEqual(Object.keys(errors), ["photos", "voice", "clip"]);
});

test("stores draft text without phone, email or receipt credentials", () => {
  assert.deepEqual(savedDraft({ ...valid, phone: "9876501234", code: "private", reference: "AZT-1234" }), {
    name: valid.name, title: valid.title, body: valid.body, consent: "true",
  });
});
