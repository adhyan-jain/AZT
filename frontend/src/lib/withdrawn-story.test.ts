import assert from "node:assert/strict";
import { test } from "node:test";
import { oldStoryLocation, withdrawnResponse } from "./withdrawn-story.ts";

test("withdrawal sends HTTP 410 with an English notice for readers and no HEAD body", async () => {
  const page = withdrawnResponse(false);
  assert.equal(page.status, 410);
  assert.equal(page.headers.get("Cache-Control"), "no-store");
  assert.match(await page.text(), /This story has been removed/);
  const head = withdrawnResponse(true);
  assert.equal(head.status, 410);
  assert.equal(await head.text(), "");
});

test("old article API locations map to the permanent public redirect target", () => {
  assert.equal(oldStoryLocation("/api/articles/%E0%A4%96%E0%A4%AC%E0%A4%B0"), "/articles/%E0%A4%96%E0%A4%AC%E0%A4%B0");
  assert.equal(oldStoryLocation("https://example.invalid/api/articles/story"), undefined);
  assert.equal(oldStoryLocation("/api/articles/next/extra"), undefined);
});
