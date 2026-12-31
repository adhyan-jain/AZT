import assert from "node:assert/strict";
import test from "node:test";
import { backendRedirect } from "./backend-fetch.ts";

test("backend redirects stay on the configured origin and under the API prefix", () => {
  const origin = "http://localhost:4000";
  assert.equal(backendRedirect(origin, "/api/articles/नई"), `${origin}/api/articles/%E0%A4%A8%E0%A4%88`);
  for (const invalid of ["//other.invalid/api/one", "https://other.invalid/api/one", "/api/../admin", "/api/%2e%2e/admin",
    "/api/one#fragment", "file:///api/one", "http://user:pass@localhost:4000/api/one", "/api\\..\\outside"]) {
    assert.equal(backendRedirect(origin, invalid), null, invalid);
  }
});
