import { beforeEach, describe, expect, it } from "vitest";
import { clearedPages } from "@/modules/search/page-text.queries";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);

const find = async (params: Record<string, string>) => {
  const res = await app().get("/api/search").query(params);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { data: any[]; nextCursor: string | null };
};

async function story(slug: string, extra: object) {
  return prisma.article.create({ data: { slug, title: "आज की खबर", isPublished: true, ...extra } });
}

async function issue(slug: string, publication: "UNRELEASED" | "LIVE" | "WITHDRAWN", text: string) {
  const edition = await prisma.edition.create({
    data: { title: `अंक ${slug}`, slug, publication, startDate: new Date("2026-12-13T00:00:00+05:30") },
  });
  const file = await prisma.editionFile.create({ data: { editionId: edition.id, state: "READY", name: "a.pdf", size: 1 } });
  await prisma.editionPage.create({ data: { fileId: file.id, pageNumber: 3, state: "READY", textContent: text, publicText: text } });
  await prisma.edition.update({ where: { id: edition.id }, data: { liveFileId: file.id } });
  return edition;
}

describe("search", () => {
  it("finds a name in any of its spellings and marks it", async () => {
    await story("a", { searchText: "श्री अग्रवाल ने दीप जलाया" });
    await story("b", { title: "Aggarwal family wins prize" });
    for (const q of ["Agarwal", "अग्रवाल", "AGRAWAL"]) {
      const { data } = await find({ q });
      expect(data.map((r) => r.url), q).toEqual(["/articles/b", "/articles/a"]);
    }
    const [, hindi] = (await find({ q: "agarwal" })).data;
    expect(hindi.matches.map(([a, b]: number[]) => hindi.snippet.slice(a, b))).toEqual(["अग्रवाल"]);
    expect((await find({ q: "agarwal दीप" })).data).toHaveLength(1);
    expect((await find({ q: "%" })).data).toEqual([]);
  });

  it("returns live stories, issues and pages, and nothing held back", async () => {
    await story("live", { searchText: "पुस्तकालय" });
    await story("draft", { searchText: "पुस्तकालय", isPublished: false });
    await story("gone", { searchText: "पुस्तकालय", isPublished: false, publication: "WITHDRAWN" });
    await issue("open", "LIVE", "नया पुस्तकालय खुला");
    await issue("unreleased", "UNRELEASED", "पुस्तकालय");
    await issue("withdrawn", "WITHDRAWN", "पुस्तकालय");

    const { data } = await find({ q: "पुस्तकालय" });
    expect(data.map((r) => r.url).sort()).toEqual(["/articles/live", "/digital-paper/open?page=3"]);
    expect(data.find((r) => r.type === "page")).toMatchObject({ pageNumber: 3, editionLabel: "अंक open" });
    expect((await find({ q: "अंक" })).data.map((r) => r.url)).toEqual(["/digital-paper/open"]);
    expect((await find({ q: "withdrawn" })).data).toEqual([]);
    expect((await find({ type: "story" })).data.map((r) => r.url)).toEqual(["/articles/live"]);
  });

  it("is live at once after publishing and empty at once after withdrawal", async () => {
    const boss = await admin();
    const made = await app().post("/api/articles").set(boss.bearer).send({ title: "मेला", content: "<p>झूले लगे</p>" });
    const url = `/api/articles/${made.body.data.id}`;
    expect((await find({ q: "झूले" })).data).toEqual([]);
    await app().post(`${url}/publish-now`).set(boss.bearer).send({});
    expect((await find({ q: "झूले" })).data).toHaveLength(1);
    await app().post(`${url}/withdraw`).set(boss.bearer).send({ reason: "x" });
    expect((await find({ q: "झूले" })).data).toEqual([]);
  });

  it("filters by date and tag, sorts and pages", async () => {
    const region = await prisma.region.create({ data: { name: "r", slug: "r" } });
    for (let n = 1; n <= 22; n++) {
      await story(`s${n}`, { searchText: "मेला", releasedAt: new Date(Date.UTC(2026, 0, n)) });
    }
    const tagged = await story("tagged", { title: "मेला", releasedAt: new Date("2025-01-01T00:00:00Z") });
    await prisma.articleRegion.create({ data: { articleId: tagged.id, regionId: region.id } });

    expect((await find({ q: "मेला" })).data[0].url).toBe("/articles/tagged");
    expect((await find({ q: "मेला", sort: "latest" })).data[0].url).toBe("/articles/s22");
    expect((await find({ q: "मेला", region: "r" })).data.map((r) => r.url)).toEqual(["/articles/tagged"]);
    expect((await find({ from: "2026-01-05", to: "2026-01-06" })).data.map((r) => r.url)).toEqual(["/articles/s6", "/articles/s5"]);

    const first = await find({ q: "मेला" });
    const second = await find({ q: "मेला", cursor: first.nextCursor! });
    expect([first.data.length, second.data.length, second.nextCursor]).toEqual([20, 3, null]);
    expect(new Set([...first.data, ...second.data].map((r) => r.url)).size).toBe(23);
  });
});

it("never returns raw extracted text and removes cleared text when an issue or page is withdrawn", async () => {
  const boss = await admin();
  const editor = await signedIn();
  await prisma.roleGrant.create({ data: { userId: editor.user.id, permission: "edition.manage" } });
  const other = await signedIn();
  await prisma.roleGrant.create({ data: { userId: other.user.id, permission: "draft.edit" } });
  const edition = await issue("proof", "LIVE", "पुराना पाठ");
  const file = await prisma.editionFile.findFirstOrThrow({ where: { editionId: edition.id } });
  const page = await prisma.editionPage.findUniqueOrThrow({ where: { fileId_pageNumber: { fileId: file.id, pageNumber: 3 } } });
  await prisma.editionPage.update({ where: { id: page.id }, data: { textContent: "प्रेस का निजी पता", publicText: null } });
  const staffPath = `/api/admin/issue-text/${edition.id}/${file.id}/3`;
  const publicPath = "/api/issue-text/proof/3";
  const lookup = () => app().get(publicPath);
  const clear = { expectedVersion: edition.version, publicText: "पुस्तकालय में दीप", printLabel: "क" };

  expect((await lookup()).status).toBe(404);
  expect((await find({ q: "निजी", issue: "proof" })).data).toEqual([]);
  expect((await app().get(staffPath).set(other.bearer)).status).toBe(404);
  expect((await app().get(staffPath).set(editor.bearer)).status).toBe(403);
  expect((await app().put(staffPath).set(editor.bearer).send(clear)).status).toBe(403);
  expect((await app().get(staffPath).set(boss.bearer)).body.data.textContent).toBe("प्रेस का निजी पता");
  const write = await app().put(staffPath).set(boss.bearer).send(clear);
  expect(write.status).toBe(200);
  expect((await lookup()).body.data).toEqual({ text: "पुस्तकालय में दीप", printLabel: "क" });
  expect((await find({ q: "पुस्तकालय", issue: "proof", month: "2026-12" })).data.map((row) => row.url)).toEqual(["/digital-paper/proof?page=3"]);
  expect((await find({ q: "पुस्तकालय", issue: "proof", month: "2026-11" })).data).toEqual([]);
  expect((await find({ q: "निजी", issue: "proof" })).data).toEqual([]);

  await prisma.edition.update({ where: { id: edition.id }, data: { publication: "WITHDRAWN" } });
  expect((await lookup()).status).toBe(404);
  expect((await find({ q: "पुस्तकालय" })).data).toEqual([]);
  await prisma.edition.update({ where: { id: edition.id }, data: { publication: "LIVE" } });
  expect((await app().put(staffPath).set(boss.bearer).send({ ...clear, publicText: null, expectedVersion: write.body.data.version })).status).toBe(200);
  expect((await lookup()).status).toBe(404);
  expect((await find({ q: "पुस्तकालय" })).data).toEqual([]);
});

it("measures the cleared-page query on generated issues and pages", async () => {
  await prisma.$executeRaw`
    INSERT INTO "Edition" (title, slug, publication, "startDate")
    SELECT 'नमूना अंक', 'plan-' || n, 'LIVE', TIMESTAMP '2026-01-01' + n * INTERVAL '1 day'
    FROM generate_series(1, 200) AS n`;
  await prisma.$executeRaw`
    INSERT INTO "EditionFile" ("editionId", name, size, state, "updatedAt")
    SELECT id, 'sample.pdf', 1, 'READY', CURRENT_TIMESTAMP FROM "Edition" WHERE slug LIKE 'plan-%'`;
  await prisma.$executeRaw`
    UPDATE "Edition" e SET "liveFileId" = f.id FROM "EditionFile" f WHERE f."editionId" = e.id AND e.slug LIKE 'plan-%'`;
  await prisma.$executeRaw`
    INSERT INTO "EditionPage" ("fileId", "pageNumber", "publicText", "textContent", state)
    SELECT e."liveFileId", n, CASE WHEN n % 8 = 0 THEN 'पुस्तकालय' WHEN n % 2 = 0 THEN 'पाठ' END, 'कच्चा पाठ', 'READY'
    FROM "Edition" e CROSS JOIN generate_series(1, 24) AS n WHERE e.slug LIKE 'plan-%'`;
  const plan = await prisma.$queryRaw<{ "QUERY PLAN": [{
    "Planning Time": number; "Execution Time": number;
    Plan: { "Actual Rows": number; "Shared Hit Blocks": number; "Shared Read Blocks": number };
  }] }[]>`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT e.id, e.title, e.slug, COALESCE(e."startDate", e."createdAt") AS date, p."pageNumber", p."publicText" AS body
    ${clearedPages} AND p."publicText" ILIKE ANY(${["%पुस्तकालय%"]})
    ORDER BY date DESC, e.id, p."pageNumber" LIMIT 21`;
  const result = plan[0]["QUERY PLAN"][0];
  console.info("Cleared-page search (200 issues, 4800 pages, 2400 cleared, 600 matches)", {
    planningMs: result["Planning Time"], executionMs: result["Execution Time"],
    rows: result.Plan["Actual Rows"], hitBlocks: result.Plan["Shared Hit Blocks"], readBlocks: result.Plan["Shared Read Blocks"],
  });
  expect(result.Plan["Actual Rows"]).toBe(21);
});
