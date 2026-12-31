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

export const attachStoryInput = z.strictObject({ expectedVersion, articleId: id, articleVersion: expectedVersion.optional() });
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
export const draftsInput = z.union([
  z.strictObject({ candidateIds: z.array(id).min(1).max(100) }),
  z.strictObject({ items: z.array(z.strictObject({ id, expectedVersion })).min(1).max(1000)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length, "एक ही खबर दो बार चुनी गई है।") }),
]);

const bbox = z.tuple([0, 1, 2, 3].map(() => z.number().min(0).max(1)) as [
  z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber,
]).refine(([x0, y0, x1, y1]) => x1 - x0 >= 0.001 && y1 - y0 >= 0.001, "बॉक्स की चौड़ाई और ऊँचाई बढ़ाएँ।");
const boxCoordinate = z.number().min(0).max(1);
export const proofInput = z.discriminatedUnion("action", [
  z.strictObject({ expectedVersion, action: z.literal("draw"), pageNumber: id, bbox }),
  z.strictObject({ expectedVersion, action: z.enum(["box", "crop"]), blockId: id, bbox }),
  z.strictObject({ expectedVersion, action: z.literal("detach"), blockId: id }),
  z.strictObject({ expectedVersion, action: z.literal("relink"), blockId: id, targetId: id, targetVersion: expectedVersion }),
  z.strictObject({ expectedVersion, action: z.enum(["ad", "story", "restore", "undo"]), reason: reason.optional() }),
  z.strictObject({ expectedVersion, action: z.literal("resolve"), code: z.string().max(100), reason }),
  z.strictObject({ expectedVersion, action: z.literal("ocr"), blockId: id }),
  z.strictObject({ expectedVersion, action: z.literal("apply-ocr"), blockId: id, jobId: id }),
]);
export const ocrResult = z.object({ text: nfc(20_000), confidence: boxCoordinate });

export const reconcileInput = z.discriminatedUnion("decision", [
  z.strictObject({ expectedVersion, decision: z.enum(["separate", "ignore"]), reason }),
  z.strictObject({ expectedVersion, decision: z.literal("revision"), articleId: id, articleVersion: expectedVersion, priorId: id.optional() }),
]);
