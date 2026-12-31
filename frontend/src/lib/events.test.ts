import assert from "node:assert/strict";
import { test } from "node:test";
import { registrationAge, validateCredentials, validateRegistration } from "./events.ts";

const start = "2026-08-05T18:45:00Z";
const today = "2026-08-01";
const teen = { label: "किशोर", minAge: 12, maxAge: 17 };
const adult = { label: "वयस्क", minAge: 18, maxAge: 60 };
const who = { participantName: "प्रतिभागी", locality: "दिल्ली", email: "example@runner.invalid" };

test("uses the event date in India and validates leap and invalid dates", () => {
  assert.equal(registrationAge("2008-08-06", start), 18);
  assert.equal(registrationAge("2008-08-07", start), 17);
  assert.equal(registrationAge("2009-02-29", start), undefined);
  assert.equal(registrationAge("2008-02-29", start), 18);
});

test("requires guardian fields only for minors and accepts adults in their age band", () => {
  assert.deepEqual(validateRegistration({ ...who, dateOfBirth: "2008-08-06" }, start, [teen, adult], today), {});
  const minor = { ...who, dateOfBirth: "2008-08-07" };
  assert.deepEqual(Object.keys(validateRegistration(minor, start, [teen, adult], today)), [
    "guardianName", "guardianPhone", "guardianConsent",
  ]);
  assert.deepEqual(validateRegistration({
    ...minor, guardianName: "अभिभावक", guardianPhone: "+91 (987) 6543210", guardianConsent: "on",
  }, start, [teen, adult], today), {});
  assert.ok(validateRegistration({ ...who, dateOfBirth: "2019-01-01" }, start, [teen], today).dateOfBirth);
});

test("requires a choice of age for other events and at least one valid contact", () => {
  assert.deepEqual(validateRegistration({ ...who, isMinor: "no" }, start, [], today), {});
  assert.ok(validateRegistration(who, start, [], today).isMinor);
  assert.ok(validateRegistration({ ...who, isMinor: "yes" }, start, [], today).guardianConsent);
  assert.ok(validateRegistration({ ...who, email: "", isMinor: "no" }, start, [], today).phone);
  assert.ok(validateRegistration({ ...who, email: "broken@", isMinor: "no" }, start, [], today).email);
});

test("accepts only supported reference and receipt code formats", () => {
  const code = "A".repeat(43);
  assert.deepEqual(validateCredentials(" azt-e23456789 ", code), {});
  assert.ok(validateCredentials("AZT-E00000000", code).reference);
  assert.ok(validateCredentials("AZT-E23456789", "short").code);
});
