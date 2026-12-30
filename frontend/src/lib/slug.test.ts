import assert from "node:assert/strict";
import { test } from "node:test";
import { slugFrom } from "./slug.ts";

test("Latin titles are slugged, titles without letters use the fallback", () => {
  assert.equal(slugFrom(" Yoga Day -- 2026! ", "x"), "yoga-day-2026");
  assert.equal(slugFrom("13 दिसंबर 2026 – 12 जनवरी 2027", "ank-2026-12-13"), "ank-2026-12-13");
});
