import assert from "node:assert/strict";
import test from "node:test";
import { articleFollowups, readingMinutes, storyGroups } from "./reader-stories.ts";

function story(id: number, names: string[] = []) {
  return {
    id,
    featuredImage: "/photo",
    isPublished: true,
    createdAt: "2026-12-01T00:00:00Z",
    releasedAt: new Date(Date.UTC(2026, 11, id)).toISOString(),
    tags: names.map((name, i) => ({ id: String(i), name, slug: `tag-${i}` })),
  };
}

const groupIds = (rows: Parameters<typeof storyGroups>[0]) =>
  storyGroups(rows).map(({ label, stories }) => [label, stories.map(({ id }) => id)]);

test("Story groups follow topic order and include every matching tag by name", () => {
  const rows = [
    story(1, ["स्वाद की दुनिया (रेसिपी)"]),
    story(2, ["जैन समाज", "जनकपुरी"]),
    story(3, ["अग्रवाल समाज"]),
    story(4, ["वैश्य समाज", "वास्तुशास्त्र"]),
    story(5, ["दिल्ली पुलिस की खबरें"]),
    story(6, ["हमारी उपलब्धियां"]),
    story(7, ["पर्व एवं त्योहार"]),
    story(8, ["राशिफल"]),
    { ...story(9), tags: undefined },
  ];
  assert.deepEqual(groupIds(rows), [
    ["Latest", [9, 8, 7, 6, 5, 4, 3, 2]],
    ["Jain Samaj", [2]],
    ["Agrawal & Vaishya", [4, 3]],
    ["Janakpuri", [2]],
    ["Delhi Police", [5]],
    ["Festivals", [7]],
    ["Our Achievements", [6]],
    ["Lifestyle", [8, 4, 1]],
  ]);
});

test("Story groups cap each topic at eight distinct published stories with pictures and omit empty topics", () => {
  const stories = Array.from({ length: 9 }, (_, i) => story(i + 1, ["जैन समाज"]));
  const rows = [
    { ...story(13, ["पर्व एवं त्योहार"]), featuredImage: "" },
    { ...story(14, ["जनकपुरी"]), isPublished: false },
    { ...story(10), releasedAt: null, createdAt: "2026-12-10T00:00:00Z" },
    ...stories,
    { ...stories[8], id: "9" },
  ];
  assert.deepEqual(groupIds(Object.freeze(rows)), [
    ["Latest", [10, 9, 8, 7, 6, 5, 4, 3]],
    ["Jain Samaj", [9, 8, 7, 6, 5, 4, 3, 2]],
  ]);
  assert.deepEqual(storyGroups(rows.slice(0, 2)), []);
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
