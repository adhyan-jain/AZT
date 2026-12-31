import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, missingPhotos, move, type ItemDraft } from "./desk.ts";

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
