import { beforeEach, describe, expect, it } from "vitest";
import { admin, app, prisma, resetDb } from "./helpers";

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
  await prisma.editionPage.create({ data: { fileId: file.id, pageNumber: 3, state: "READY", textContent: text } });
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
