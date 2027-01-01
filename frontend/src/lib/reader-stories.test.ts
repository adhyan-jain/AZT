import assert from "node:assert/strict";
import test from "node:test";
import { articleFollowups, readingMinutes, resolveStoryCircles, type StoryCircle } from "./reader-stories.ts";

function circle(label: string, storyIds: number[], fields: Partial<StoryCircle> = {}): StoryCircle {
  return { label, hidden: false, storyIds, cover: null, ...fields };
}

test("Story circles preserve editorial order and omit hidden circles and unavailable stories", () => {
  const stories = [
    { id: 1, isPublished: true, featuredImage: "/first.webp" },
    { id: 2, isPublished: false, featuredImage: "/draft.webp" },
    { id: "3", isPublished: true, featuredImage: "/third.webp" },
    { id: 4, isPublished: true, featuredImage: null },
    { id: 5, isPublished: true, featuredImage: "/old.webp", publication: "WITHDRAWN" },
  ];
  const circles = [
    circle("Second alphabetically", [2, 3, 4, 5, 1, 99]),
    circle("Hidden", [1], { hidden: true }),
    circle("First alphabetically", [1, 3]),
    circle("Empty", []),
    circle("No photos", [4]),
    circle("Unavailable", [2, 5, 99]),
  ];
  assert.deepEqual(resolveStoryCircles(circles, stories), [
    { label: "Second alphabetically", cover: "/third.webp", stories: [stories[2], stories[0]] },
    { label: "First alphabetically", cover: "/first.webp", stories: [stories[0], stories[2]] },
  ]);
  assert.deepEqual(resolveStoryCircles([], stories), []);
});

test("A custom cover keeps published stories without photos, but cannot fill an empty circle", () => {
  const cover = "11111111-1111-4111-8111-111111111111.webp";
  const story = { id: 1, isPublished: true, featuredImage: null };
  const circles = [circle("With cover", [1], { cover }), circle("Empty with cover", [9], { cover })];
  assert.deepEqual(resolveStoryCircles(circles, [story]), [
    { label: "With cover", cover: `/api/media/${cover}`, stories: [story] },
  ]);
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
