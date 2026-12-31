import type { Tx } from "@/lib/command";
import prisma from "@/utils/prisma";

type Item = { id: number; name: string; slug: string };
type TaxonomyTable = {
  findMany(args: { orderBy: { name: "asc" } }): Promise<Item[]>;
  findUnique(args: { where: { slug: string } }): Promise<Item | null>;
  create(args: { data: { name: string; slug: string } }): Promise<Item>;
  update(args: { where: { id: number }; data: { name: string; slug?: string } }): Promise<Item>;
  delete(args: { where: { id: number } }): Promise<Item>;
};

export const taxonomyTable = (db: Tx, kind: "region" | "community" | "category"): TaxonomyTable => db[kind];
export type Taxonomy = Parameters<typeof taxonomyTable>[1];

export const listTaxonomy = (kind: Taxonomy) => taxonomyTable(prisma, kind).findMany({ orderBy: { name: "asc" } });
