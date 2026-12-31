import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightSegments, readHighlights, resultHref } from "./search-highlight.ts";
import { articleHtml } from "./sanitize.ts";

test("highlights words as literal text and keeps the source page number", () => {
  const result = resultHref("/digital-paper/अंक?page=3", ["दीप", "A.*"]);
  const url = new URL(result, "https://example.invalid");
  assert.equal(url.searchParams.get("page"), "3");
  assert.deepEqual(readHighlights(url.searchParams.get("highlight")), ["दीप", "A.*"]);
  assert.deepEqual(highlightSegments("A.* और दीप", ["दीप", "A.*"]).filter((part) => part.hit).map((part) => part.text), ["A.*", "दीप"]);
  assert.equal(resultHref("//example.invalid/a", ["दीप"]), "/search");
});

test("does not interpret search terms as markup or touch link addresses", () => {
  assert.equal(articleHtml('<p>दीप <a href="/दीप">दीप</a> &lt;img&gt;</p>', ["दीप", "<img>"]),
    '<p><mark>दीप</mark> <a href="/दीप" rel="noopener noreferrer nofollow"><mark>दीप</mark></a> &lt;img&gt;</p>');
});
