import assert from "node:assert/strict";
import { test } from "node:test";
import { filterArchive, issueDay } from "./archive.ts";
import type { Edition } from "../types/index.ts";

const edition = (id: string, startDate: string, special = false): Edition => ({
  id, slug: id, title: id, startDate, special, endDate: "", pdfUrl: "", coverImage: "", description: "", createdAt: "",
});

test("archive filters by start date in India and includes both range endpoints", () => {
  const issues = [edition("dec", "2026-12-31T18:29:59Z"), edition("jan", "2026-12-31T18:30:00Z", true), edition("feb", "2027-02-12T18:30:00Z")];
  assert.equal(issueDay(issues[1].startDate), "2027-01-01");
  assert.deepEqual(filterArchive(issues, { year: "2027", month: "01", from: "2027-01-01", to: "2027-01-01", type: "special" }).map(({ id }) => id), ["jan"]);
  assert.deepEqual(filterArchive(issues, { year: "2027", type: "regular" }).map(({ id }) => id), ["feb"]);
});
