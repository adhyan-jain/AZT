import assert from "node:assert/strict";
import { test } from "node:test";
import type { Box, CandidateSummary } from "../types/api.ts";
import { adjustBox, boundStories, changes, enclosingBox, overlayOrder, queueItems, missingPhotos, move, validBox, type ItemDraft } from "./desk.ts";

const base: ItemDraft = {
  title: "a",
  byline: "",
  kind: "STORY",
  blocks: [
    { id: 1, role: "HEADLINE", text: "one" },
    { id: 2, role: "BODY", text: "two" },
  ],
};

test("nothing changed", () => assert.equal(changes(base, structuredClone(base)), null));

test("only the edited fields are sent", () => {
  const draft = { ...base, blocks: [base.blocks[0], { ...base.blocks[1], text: "new" }] };
  assert.deepEqual(changes(base, draft), { blocks: [{ id: 2, text: "new" }] });
});

test("reordering sends the new order of every block", () => {
  assert.deepEqual(changes(base, { ...base, blocks: move(base.blocks, 1, -1) }), { blocks: [{ id: 2, order: 0 }, { id: 1, order: 1 }] });
});

test("missing photos are added up across drafts", () => assert.match(missingPhotos([{ missingImages: 2 }, { missingImages: 0 }, { missingImages: 1 }]), /^3 तस्वीरें/));

test("larger boxes are painted first and every overlapping region keeps its identity", () => {
  const box = (id: number, bbox: Box) => ({ id, bbox });
  const regions = [box(3, [0.2, 0.2, 0.25, 0.25]), box(2, [0, 0, 0.8, 0.8]), box(1, [0, 0, 1, 1]), box(4, [0.2, 0.2, 0.25, 0.25])];
  assert.deepEqual(overlayOrder(regions).map((r) => r.id), [1, 2, 3, 4]);
  assert.deepEqual(regions.map((r) => r.id), [3, 2, 1, 4]);
  assert.ok(validBox([0.2, 0.2, 0.2005, 0.25], 0));
});

test("box edits stay inside the page and drawing works in every direction", () => {
  assert.deepEqual(adjustBox([0.5, 0.5, 0.8, 0.8], 0.5, -1, false), [0.7, 0, 1, 0.3]);
  assert.deepEqual(adjustBox([0.5, 0.5, 0.8, 0.8], -1, 1, true), [0.5, 0.5, 0.501, 1]);
  assert.deepEqual(enclosingBox([0.8, 0.6], [0.4, 0.1]), [0.4, 0.1, 0.8, 0.6]);
});

test("only selected clean stories are submitted with the versions shown", () => {
  const first: CandidateSummary = { id: 1, version: 6, runId: 1, title: "नगर की खबर", byline: null, order: 1,
    kind: "STORY", state: "NEEDS_REVIEW", confidence: 1, flags: [], articleId: null, pages: [2] };
  const queue = queueItems([
    first, { ...first, id: 2, reasons: ["मिलती खबर देखें।"] }, { ...first, id: 3, kind: "AD", state: "EXCLUDED" },
    { ...first, id: 4, kind: "UNCERTAIN" }, { ...first, id: 5, state: "SUPERSEDED" },
  ]);
  assert.deepEqual(queue.stories.map((c) => c.id), [1, 2]);
  assert.deepEqual(queue.exceptions.map((c) => c.id), [2, 4]);
  assert.deepEqual(queue.removed.map((c) => c.id), [3]);
  assert.deepEqual(boundStories(queue.stories, []), [{ id: 1, expectedVersion: 6 }]);
  assert.deepEqual(boundStories(queue.stories, [1]), []);
});
