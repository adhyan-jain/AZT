import { z } from "zod";

export const directoryInput = z.object({
  title: z.string().trim().min(1),
  slug: z.string().trim().optional(),
  description: z.string().nullish(),
  releaseDate: z.union([z.literal(""), z.string().pipe(z.coerce.date())]).nullish(),
  pdfUrl: z.string().trim().min(1),
});
export const directoryUpdate = directoryInput.partial().extend({ pdfUrl: directoryInput.shape.pdfUrl.nullish() });

export const listingSlug = z.string().trim().max(150).regex(/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u);
const datetime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const field = z.enum(["NAME", "DESCRIPTION", "COMMUNITY", "LOCALITY", "WEBSITE", "PHOTO"]);
export const listingInput = z.strictObject({
  expectedVersion: z.number().int().min(0),
  slug: listingSlug,
  kind: z.enum(["PERSON", "ORGANISATION", "BUSINESS"]),
  fields: z.array(z.strictObject({
    field,
    value: z.string().trim().max(1500).transform((value) => value.normalize("NFC")),
    approved: z.boolean(),
    assetName: z.string().regex(/^[0-9a-f-]{36}\.webp$/).optional(),
  })).min(1).max(6),
  consent: z.strictObject({
    purpose: z.string().trim().min(1).max(300),
    evidence: z.string().trim().min(1).max(1500),
    at: datetime,
    expiresAt: datetime,
  }).nullable(),
}).superRefine(({ fields }, ctx) => {
  const problem = (message: string) => ctx.addIssue({ code: "custom", path: ["fields"], message });
  if (new Set(fields.map((item) => item.field)).size !== fields.length) problem("हर जानकारी एक बार दें");
  if (!fields.some((item) => item.field === "NAME" && item.value)) problem("नाम लिखें");
  for (const item of fields) {
    if (!item.value) problem(item.field === "PHOTO" ? "तस्वीर के बारे में लिखें" : "खाली जानकारी हटाएँ");
    if ((item.field === "PHOTO") !== !!item.assetName) problem("तस्वीर चुनें");
    if (item.field === "WEBSITE" && !z.url({ protocol: /^https?$/ }).safeParse(item.value).success) problem("वेबसाइट का पूरा पता लिखें");
  }
});

export const listingAction = z.strictObject({
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500).optional(),
});
export const listingPage = z.object({
  q: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
