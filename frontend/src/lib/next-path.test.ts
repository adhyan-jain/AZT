import assert from "node:assert/strict";
import { test } from "node:test";
import { afterLogin, loginPath, safeNext } from "./next-path.ts";

test("keeps same-site paths, queries, fragments and Hindi slugs", () => {
  for (const path of ["/", "/admin/articles?state=DRAFT&mine=1", "/खबर/दिल्ली#शीर्षक", "/search?q=https%3A%2F%2Fexample.com"]) {
    assert.equal(safeNext(path), path);
  }
  assert.equal(loginPath("/login/mfa", "/admin/users?role=ADMIN"), "/login/mfa?next=%2Fadmin%2Fusers%3Frole%3DADMIN");
});

test("rejects open redirects and unsafe path encodings", () => {
  for (const path of [
    "", "admin", "https://example.com", "javascript:alert(1)", "//example.com", "///example.com", "\\example.com",
    "/\\example.com", "/a\\b", "/\t/example.com", "/\n/example.com", "/%5Cexample.com", "/%2Fexample.com",
    "/%09/example.com", "/%252Fexample.com", "/%255Cexample.com", "/foo/..//example.com", "/foo/%2e%2e//example.com", "/.%2F%2Fexample.com", "/%zz",
  ]) assert.equal(safeNext(path), null, path);
  assert.equal(afterLogin(undefined, true), "/admin");
  assert.equal(afterLogin("//example.com", false), "/");
  assert.equal(loginPath("/login", "//example.com"), "/login");
});
