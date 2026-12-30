import { beforeEach, describe, expect, it } from "vitest";
import { slugify } from "@/utils/slugify";
import { admin, app, prisma, resetDb } from "./helpers";

beforeEach(resetDb);

describe("slugs", () => {
  it("keeps Devanagari letters and marks, and still handles English", () => {
    expect(slugify("  गाँव में नया पुस्तकालय! ")).toBe("गाँव-में-नया-पुस्तकालय");
    expect(slugify("Jain Mandir -- 2026 (भाग १)।")).toBe("jain-mandir-2026-भाग-१");
    expect(slugify("!!! ।।")).toBe("");
  });

  it("gives Hindi tags distinct, non-empty slugs and never moves one on rename", async () => {
    const boss = await admin();
    const create = async (name: string) =>
      (await app().post("/api/categories").set(boss.bearer).send({ name })).body.data;
    const [a, b, c, d] = [await create("शिक्षा"), await create("खेल"), await create("शिक्षा!"), await create("!!")];
    expect([a.slug, b.slug, c.slug, d.slug]).toEqual(["शिक्षा", "खेल", "शिक्षा-2", "category"]);
    const renamed = await app().put(`/api/categories/${a.id}`).set(boss.bearer).send({ name: "विद्या" });
    expect(renamed.body.data).toMatchObject({ name: "विद्या", slug: "शिक्षा" });
    expect(await prisma.category.count()).toBe(4);
  });
});
