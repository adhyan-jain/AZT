import assert from "node:assert/strict";
import { test } from "node:test";
import { xml, xmlText } from "./syndication.ts";

test("keeps Hindi in XML and escapes content and invalid XML characters", async () => {
  const title = xmlText('खबर < आज & कल > "अंक" \u0000');
  assert.equal(title, "खबर &lt; आज &amp; कल &gt; &quot;अंक&quot; ");
  const feed = xml(`<title>${title}</title>`, "application/rss+xml");
  assert.equal(feed.headers.get("Content-Type"), "application/rss+xml; charset=utf-8");
  assert.equal(feed.headers.get("Cache-Control"), "no-store");
  assert.match(await feed.text(), /^<\?xml version="1.0" encoding="UTF-8"\?>\n<title>खबर/);
});
