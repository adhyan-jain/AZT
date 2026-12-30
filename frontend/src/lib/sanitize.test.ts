import assert from "node:assert/strict";
import { test } from "node:test";
import { articleHtml } from "./sanitize.ts";

const attacks = [
  '<script>alert(1)</script>',
  '<img src="x" onerror="alert(1)">',
  '<p onclick="alert(1)" style="position:fixed">क</p>',
  '<a href="javascript:alert(1)">क</a>',
  '<a href="JaVaScRiPt:alert(1)">क</a>',
  '<a href="jav&#x61;script:alert(1)">क</a>',
  '<a href="java\tscript:alert(1)">क</a>',
  '<a href="data:text/html,<script>alert(1)</script>">क</a>',
  '<a href="//evil.example/x">क</a>',
  '<iframe src="https://evil.example"></iframe>',
  '<svg onload="alert(1)"><a xlink:href="javascript:alert(1)">क</a></svg>',
  '<object data="x.swf"></object><embed src="x.swf"><form action="/x"><input></form>',
  '<img src="data:image/svg+xml;base64,PHN2Zz4=">',
];

test("removes script, handlers, unsafe URLs and embeds", () => {
  for (const attack of attacks) {
    assert.doesNotMatch(
      articleHtml(attack),
      /<(script|iframe|svg|object|embed|form|input)|\son\w+=|style=|javascript:|data:|evil\.example|alert\(1\)<\/script/i,
      attack,
    );
  }
});

test("keeps the allowed formatting and hardens links", () => {
  const out = articleHtml(
    '<h2>शीर्षक</h2><ul><li>एक</li></ul><blockquote>उद्धरण</blockquote><figure><img src="https://example.test/a.jpg" alt="अ"><figcaption>चित्र</figcaption></figure><a href="/articles/x">पढ़ें</a>',
  );
  for (const tag of ["<h2>", "<li>", "<blockquote>", "<figure>", "<figcaption>", 'src="https://example.test/a.jpg"']) assert.ok(out.includes(tag), tag);
  assert.ok(out.includes('<a href="/articles/x" rel="noopener noreferrer nofollow">'));
});

test("plain text becomes paragraphs", () => {
  assert.equal(articleHtml("पहला\nवाक्य\n\nदूसरा & तीसरा"), "<p>पहला<br />वाक्य</p><p>दूसरा &amp; तीसरा</p>");
});
