import assert from "node:assert/strict";
import { test } from "node:test";
import { newBlock, resolveHomeBlocks } from "./home-blocks.ts";

const now = Date.parse("2026-12-31T12:00:00Z");
const stories = [
  { id: "1", isPublished: true, isHighlighted: false, createdAt: "2026-12-31" },
  { id: "2", isPublished: true, isHighlighted: true, createdAt: "2026-12-30" },
  { id: "3", isPublished: true, isHighlighted: false, createdAt: "2026-12-29" },
  { id: "4", isPublished: false, isHighlighted: true, createdAt: "2026-12-28" },
];

test("pins lead in the first eligible block and are deduplicated across blocks", () => {
  const result = resolveHomeBlocks([
    newBlock("topic", { pinnedIds: [3, 3, 4], limit: 2 }),
    newBlock("lead", { pinnedIds: [3], limit: 2 }),
    newBlock("picks", { fallback: "hide" }),
  ], stories, now, (story) => story.id === "1");
  assert.deepEqual(result.map(({ stories: items }) => items.map(({ id }) => id)), [["3", "1"], ["2"]]);
});

test("expired and hidden blocks never consume pins; latest fallback repeats only once no fresh stories remain", () => {
  const result = resolveHomeBlocks([
    newBlock("latest", { expiresAt: "2026-12-31T12:00:00Z" }),
    newBlock("lead", { hidden: true }),
    newBlock("picks"),
    newBlock("topic", { limit: 1, pinnedIds: [2] }),
    newBlock("topic", { limit: 1, pinnedIds: [2] }),
    newBlock("topic", { limit: 1, pinnedIds: [2] }),
  ], stories, now, () => false);
  assert.deepEqual(result.map(({ stories: items }) => items.map(({ id }) => id)), [["2"], ["1"], ["3"], ["2"]]);
});

test("a published pin can appear even when it lies outside the latest story page", () => {
  const old = { ...stories[0], id: "5", createdAt: "2020-01-01" };
  const result = resolveHomeBlocks([newBlock("latest", { pinnedIds: [5], limit: 2 })], stories, now, () => false, [old]);
  assert.deepEqual(result[0].stories.map(({ id }) => id), ["5", "1"]);
});

test("topic feeds can show a matching story older than the latest story page", () => {
  const old = { ...stories[0], id: "5", createdAt: "2020-01-01" };
  const blocks = [newBlock("topic", { collectionSlug: "local", limit: 2 }), newBlock("latest", { limit: 1 })];
  const result = resolveHomeBlocks(blocks, stories, now, () => false, [], () => [old]);
  assert.deepEqual(result.map(({ stories: rows }) => rows.map(({ id }) => id)), [["5"], ["1"]]);
});
