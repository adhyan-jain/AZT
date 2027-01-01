import assert from "node:assert/strict";
import test from "node:test";
import { safeStoryCopy, readStoryCopy, writeStoryCopy, clearStoryCopies } from "./unsent-story.ts";

test("retains editorial text and strips contact details and private asset links", () => {
  const copy = safeStoryCopy({
    title: "परीक्षण खबर", excerpt: "नाम: user@example.invalid",
    content: '<p>एक खबर। फोन ९८७६५-४३२१०</p><a href="mailto:private@example.invalid">लिंक</a><img src="/api/media/private.pdf">',
  });
  assert.equal(copy.title, "परीक्षण खबर");
  assert.match(copy.content, /एक खबर/);
  assert.doesNotMatch(JSON.stringify(copy), /example\.invalid|९८७६५|private\.pdf|mailto/);
});

test("only reads copies for the given account and clears the editor's keys on logout", () => {
  const data = new Map<string, string>();
  const store = { get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null, removeItem: (key: string) => { data.delete(key); },
    setItem: (key: string, value: string) => { data.set(key, value); } };
  const fields = { title: "परीक्षण खबर", excerpt: "", content: "पाठ" };
  writeStoryCopy(store, 1, "30", fields, 4);
  store.setItem("elsewhere", "keep");
  assert.equal(readStoryCopy(store, 1, "30")?.version, 4);
  assert.equal(readStoryCopy(store, 2, "30"), null);
  clearStoryCopies(store);
  assert.equal(readStoryCopy(store, 1, "30"), null);
  assert.equal(store.getItem("elsewhere"), "keep");
});

test("strips contacts that span formatting or contain invisible characters", () => {
  const copy = safeStoryCopy({ title: "खबर", excerpt: "user＠example.invalid",
    content: "<p>जानकारी <b>निजी</b><i>@example.invalid</i> और <em>९८७६५</em>-४३२१०</p>" });
  assert.doesNotMatch(JSON.stringify(copy), /example\.invalid|९८७६५|४३२१०/);
  assert.match(copy.content, /जानकारी/);
  assert.equal(safeStoryCopy({ ...copy, excerpt: "निज​ी@example.invalid" }).excerpt, "[email]");
});
