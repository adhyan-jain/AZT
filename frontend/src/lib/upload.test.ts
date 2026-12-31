import { strict as assert } from "node:assert";
import { test } from "node:test";
import { intakeError, MAX_PDF } from "./upload.ts";

const file = (name: string, size = 60) => Object.defineProperty(new File(["test"], name), "size", { value: size });

test("one selection can include a large Quark project, its PDF and a text export", () => {
  assert.equal(intakeError([file("issue.QXD", 544 * 1024 * 1024), file("issue.pdf"), file("hints.txt")]), "");
  assert.ok(intakeError([file("issue.pdf", MAX_PDF + 1)]));
  assert.ok(intakeError([file("issue.qxp", 1536 * 1024 * 1024 + 1)]));
});

test("a waiting Quark import accepts one PDF and a bundle is a separate upload", () => {
  assert.equal(intakeError([file("export.pdf")], true), "");
  assert.ok(intakeError([file("export.qxp")], true));
  assert.ok(intakeError([file("package.zip"), file("export.pdf")]));
});
