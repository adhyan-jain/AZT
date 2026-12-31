import { z } from "zod";

export const searchType = z.enum(["story", "issue", "page", "person", "organisation", "event", "directory", "place", "topic", "community"]);
const slug = z.string().max(200).optional();
export const searchQuery = z.object({
  q: z.string().trim().max(200).default(""),
  type: searchType.optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
  year: z.string().regex(/^\d{4}$/).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  category: slug, community: slug, region: slug, place: slug, person: slug, organisation: slug,
  issue: slug,
  sort: z.enum(["relevance", "latest"]).default("relevance"),
  cursor: z.string().max(100).optional(),
});
export type SearchQuery = z.infer<typeof searchQuery>;
export const pageClearance = z.strictObject({
  expectedVersion: z.number().int().positive(),
  publicText: z.string().trim().min(1).max(200000).transform((value) => value.normalize("NFC")).nullable(),
  printLabel: z.string().trim().min(1).max(32).nullable(),
});
