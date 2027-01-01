import assert from "node:assert/strict";
import test from "node:test";
import { defaultFooter, footerDescription, menuGroups, site } from "./nav.ts";
import { publicationBrand } from "./publication.ts";

test("published branding overrides defaults and legacy documents fall back field by field", () => {
  assert.deepEqual(publicationBrand(), { name: site.name, description: site.description, tagline: site.tagline });
  const legacy = { title: "नगर पत्र", description: "", details: "" };
  assert.deepEqual(publicationBrand(legacy), { name: legacy.title, description: site.description, tagline: site.tagline });
  const brand = publicationBrand({ ...legacy, description: "Local news", tagline: "Your local paper" });
  assert.deepEqual(brand, { name: legacy.title, description: "Local news", tagline: "Your local paper" });
  assert.equal(defaultFooter(brand).description, brand.description);
  assert.equal(defaultFooter(brand).groups.flatMap(({ items }) => items).find(({ href }) => href === "/about")?.label, brand.name);
  assert.equal(footerDescription(brand, defaultFooter(site)), brand.description);
  assert.equal(footerDescription(brand, { description: "Custom footer introduction" }), "Custom footer introduction");
});

test("menu fallback is populated and an explicitly empty menu stays empty", () => {
  const groups = menuGroups();
  assert.ok(groups.length);
  assert.ok(groups.every(({ items }) => items.every((item) => Object.keys(item).every((key) => key === "label" || key === "href"))));
  assert.deepEqual(menuGroups([]), []);
});
