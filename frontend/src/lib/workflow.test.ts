import assert from "node:assert/strict";
import { test } from "node:test";
import { segments, storyActions } from "./workflow.ts";

test("actions follow state and permission", () => {
  const all = ["draft.submit", "approval.grant", "publication.publish", "publication.schedule", "publication.withdraw"];
  assert.deepEqual(storyActions("DRAFT", "UNRELEASED", all), ["publish-now", "submit"]);
  assert.deepEqual(storyActions("IN_REVIEW", "UNRELEASED", all), ["approve", "request-changes", "reject"]);
  assert.deepEqual(storyActions("APPROVED", "UNRELEASED", all), ["release", "schedule"]);
  // Correcting a live story needs its own permission.
  assert.deepEqual(storyActions("APPROVED", "LIVE", all), ["schedule", "withdraw"]);
  assert.deepEqual(storyActions("DRAFT", "UNRELEASED", [{ action: "draft.submit", allowed: false }]), []);
});

test("snippet ranges become text segments, never markup", () => {
  assert.deepEqual(segments("<b>दिल्ली</b>", [[3, 9]]), [
    { text: "<b>", hit: false },
    { text: "दिल्ली", hit: true },
    { text: "</b>", hit: false },
  ]);
  assert.deepEqual(segments("abcd", [{ start: 2, end: 99 }, { start: 0, end: 3 }]).map((s) => s.text), ["abc", "d"]);
});
