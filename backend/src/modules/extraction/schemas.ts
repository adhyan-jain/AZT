import { z } from "zod";

export const manualInput = z.strictObject({
  reason: z.string().trim().min(1, "कारण लिखें।").max(500),
});

const id = z.number().int().positive();
const expectedVersion = z.number().int().positive();
const reason = z.string().trim().min(1).max(1000);
const order = z.number().int().min(0).max(100_000);
const nfc = (max: number) => z.string().max(max).transform((s) => s.normalize("NFC"));
/** Blank means unknown. */
const optionalLine = (max: number) =>
  nfc(max)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional();

export const attachStoryInput = z.strictObject({ expectedVersion, articleId: id });
export const manualStoryInput = z.strictObject({
  pageNumber: id,
  title: nfc(300).refine((s) => !!s.trim(), "शीर्षक लिखें।"),
  text: nfc(20_000).refine((s) => !!s.trim(), "ख़बर का पाठ लिखें।"),
});

export const patchInput = z.strictObject({
  expectedVersion,
  title: optionalLine(300),
  byline: optionalLine(200),
  kind: z.enum(["STORY", "AD", "NOTICE", "UNCERTAIN"]).optional(),
  order: order.optional(),
  blocks: z
    .array(
      z.strictObject({
        id,
        text: nfc(20_000).optional(),
        role: z.enum(["HEADLINE", "DECK", "BYLINE", "BODY", "CAPTION", "IMAGE"]).optional(),
        order: order.optional(),
      }),
    )
    .max(500)
    .optional(),
});
export const splitInput = z.strictObject({ expectedVersion, blockIds: z.array(id).min(1).max(500) });
export const mergeInput = z.strictObject({
  candidates: z
    .array(z.strictObject({ id, expectedVersion }))
    .min(2)
    .max(50)
    .refine((list) => new Set(list.map((c) => c.id)).size === list.length, "The same item is listed twice"),
});
export const verifyInput = z.strictObject({ expectedVersion });
export const reasonInput = z.strictObject({ expectedVersion, reason });
export const draftsInput = z.strictObject({ candidateIds: z.array(id).min(1).max(100) });
