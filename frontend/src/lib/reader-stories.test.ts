import assert from "node:assert/strict";
import test from "node:test";
import { articleFollowups, readingMinutes, storyStrip } from "./reader-stories.ts";

test("Stories keep the home order and include at most eight distinct published stories with pictures", () => {
  const stories = Array.from({ length: 10 }, (_, i) => ({ id: String(i), featuredImage: "/photo", isPublished: true }));
  const rows = [
    { id: "empty", featuredImage: "", isPublished: true },
    { id: "draft", featuredImage: "/photo", isPublished: false },
    stories[2],
    ...stories,
  ];
  assert.deepEqual(storyStrip(rows).map(({ id }) => id), ["2", "0", "1", "3", "4", "5", "6", "7"]);
});

test("Next story prefers matching topics and related stories exclude the current, next, and unpublished stories", () => {
  const locality = { id: "1", name: "जनकपुरी", slug: "janakpuri" };
  const tag = { id: "3", name: "शिक्षा", slug: "education" };
  const current = { id: "1", isPublished: true, regions: [locality], tags: [tag] };
  const unmatched = { id: "2", isPublished: true, categories: [locality] };
  const draft = { id: "3", isPublished: false, regions: [locality] };
  const next = { id: "4", isPublished: true, tags: [tag] };
  const related = { id: "5", isPublished: true, regions: [locality] };
  assert.deepEqual(articleFollowups(current, [current, unmatched, draft, next, related]), { next, related: [related] });
  assert.deepEqual(articleFollowups(current, [current, unmatched]), { next: unmatched, related: [] });
  assert.deepEqual(articleFollowups(current, [current, draft]), { next: undefined, related: [] });
});

test("Reading time uses visible Hindi words and ignores markup and image attributes", () => {
  assert.equal(readingMinutes('<img src="/photo" alt="इतने शब्द नहीं">'), 0);
  const body = "<p>ख़बर</p>".repeat(180);
  assert.equal(readingMinutes(body), 1);
  assert.equal(readingMinutes(`${body}<p><mark>ज़ि</mark>ला</p>`), 2);
});
