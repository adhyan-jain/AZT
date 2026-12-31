import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "@tiptap/pm/model";
import { altMarks } from "./images.ts";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    image: { group: "block", attrs: { src: {}, alt: { default: null } } },
    text: {},
  },
});
const image = (alt: string | null) => schema.node("image", { src: "/api/media/a.webp", alt });

test("marks only pictures without a description, leaving the document alone", () => {
  const doc = schema.node("doc", null, [image(null), image("मंच"), image("  "), schema.node("paragraph", null, [schema.text("क")])]);
  const before = JSON.stringify(doc.toJSON());
  assert.deepEqual([...new Set(altMarks(doc).find().map((d) => d.from))], [0, 2]);
  assert.equal(altMarks(doc).find().length, 4);
  assert.equal(JSON.stringify(doc.toJSON()), before);
});
