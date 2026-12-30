import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultLastDay, issueWindow } from "./issues.ts";

test("13th to 12th window, end exclusive, IST", () => {
  assert.equal(defaultLastDay("2026-12-13"), "2027-01-12");
  assert.deepEqual(issueWindow("2026-12-13", "2027-01-12"), {
    startDate: "2026-12-13T00:00:00+05:30",
    endDate: "2027-01-13T00:00:00+05:30",
  });
});
