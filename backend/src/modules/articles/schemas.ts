import { z } from "zod";

const blankToNull = (value: unknown) => (value === "" ? null : value);
const id = z.coerce.number().int().positive();
const optionalId = z.preprocess(blankToNull, id.nullable()).optional();
const ids = z.array(id).max(200).optional();
const text = z.string().nullable().optional();

// Only these fields can be changed; anything else (id, createdAt...) is refused.
export const updateArticleInput = z.strictObject({
  title: z.string().trim().min(1).optional(),
  slug: z.string().trim().min(1).optional(),
  excerpt: text,
  content: text,
  featuredImage: text,
  author: text,
  score: z.number().int().optional(),
  pdfPageNumber: optionalId,
  editionId: optionalId,
  standalone: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  isHighlighted: z.boolean().optional(),
  regionIds: ids,
  communityIds: ids,
  categoryIds: ids,
});
