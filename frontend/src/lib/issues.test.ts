import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultLastDay, defaultStart, issueWindow } from "./issues.ts";

test("13th to 12th window, end exclusive, IST", () => {
  assert.equal(defaultLastDay("2026-12-13"), "2027-01-12");
  assert.deepEqual(issueWindow("2026-12-13", "2027-01-12"), {
    startDate: "2026-12-13T00:00:00+05:30",
    endDate: "2027-01-13T00:00:00+05:30",
  });
});

test("default issue starts on the latest 13th in IST", () => {
  assert.equal(defaultStart(new Date("2026-12-31T12:00:00+05:30")), "2026-12-13");
  assert.equal(defaultStart(new Date("2027-01-12T23:59:00+05:30")), "2026-12-13");
  assert.equal(defaultStart(new Date("2027-01-12T18:30:00Z")), "2027-01-13");
});
