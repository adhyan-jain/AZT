import assert from "node:assert/strict";
import { test } from "node:test";
import type { Article } from "../types";
import { sectionStories, topicStories } from "./sections.ts";

const story = (id: string, names: string[] = [], isPublished = true) =>
  ({ id, isPublished, communities: names.map((name) => ({ id: name, name, slug: "-" })) }) as unknown as Article;

test("a section keeps tagged stories even when all are already shown as lead stories", () => {
  const all = [story("1", ["जैन समाज"]), story("2", ["जैन समाज"])];
  const got = sectionStories(all, new Set(["1", "2"]), (a) => !!a.communities?.length);
  assert.deepEqual(got.map((a) => a.id), ["1", "2"]);
});

test("unshown stories come first", () => {
  const all = [story("1", ["x"]), story("2", ["x"])];
  assert.deepEqual(sectionStories(all, new Set(["1"]), () => true).map((a) => a.id), ["2", "1"]);
});

test("a topic matches a Hindi-named tag by name and skips unpublished", () => {
  const all = [story("1", ["जैन समाज"]), story("2", ["जैन समाज"], false), story("3", ["अग्रवाल समाज"])];
  const got = topicStories({ slug: "jain-samaj", label: "जैन समाज" }, all);
  assert.deepEqual(got.map((a) => a.id), ["1"]);
});

test("a topic includes a published story classified only with a story tag", () => {
  const tagged = { ...story("1"), tags: [{ id: "1", name: "जनकपुरी", slug: "old-janakpuri" }] };
  const topic = { slug: "janakpuri", label: "Janakpuri", tag: "जनकपुरी" };
  assert.deepEqual(topicStories(topic, [tagged, story("2")]).map((a) => a.id), ["1"]);
});
