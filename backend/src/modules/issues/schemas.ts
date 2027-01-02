import { z } from "zod";

// A plain date means midnight in the editorial time zone.
const date = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((s) => new Date(s.length === 10 ? `${s}T00:00:00+05:30` : s));

const fields = {
  title: z.string().trim().min(1).max(200),
  startDate: date,
  endDate: date,
  year: z.number().int().positive().max(100_000).nullish(),
  issueNo: z.number().int().positive().max(100_000).nullish(),
  price: z.number().nonnegative().max(100_000).nullish(),
  description: z.string().max(5000).nullish(),
  special: z.boolean().optional(),
  expectedPages: z.number().int().min(1).max(200).nullish(),
};

const expectedVersion = z.number().int().positive();

export const createIssueInput = z.strictObject({ ...fields, slug: z.string().trim().min(1).max(200).optional() });
export const patchIssueInput = z.strictObject({ ...z.object(fields).partial().shape, expectedVersion });
export const coverInput = z.strictObject({ pageNumber: z.number().int().positive(), expectedVersion });
export const storySelection = z.array(z.strictObject({
  id: expectedVersion.max(2147483647), revisionId: expectedVersion.max(2147483647), expectedVersion,
})).max(25).refine((stories) => new Set(stories.map(({ id }) => id)).size === stories.length,
  "हर खबर एक बार चुनें").transform((stories) => stories.sort((a, b) => a.id - b.id));

export const approveInput = z.strictObject({
  fileId: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  clearedWholeFile: z.literal(true),
  stories: storySelection.optional(),
  expectedVersion,
});
export const releaseInput = z.strictObject({ expectedVersion: expectedVersion.optional(), stories: storySelection.optional() })
  .refine((value) => !value.stories?.length || value.expectedVersion !== undefined,
    { path: ["expectedVersion"], message: "अंक की मौजूदा प्रति चुनें" });
export const withdrawInput = z.strictObject({
  reason: z.string().trim().min(1).max(500),
  expectedVersion: expectedVersion.optional(),
});

export const MAX_PDF_BYTES = 500 * 1024 * 1024;
export const MAX_QUARK_BYTES = 1536 * 1024 * 1024;
export const PART_BYTES = 5 * 1024 * 1024;

export function intakeKind(name: string) {
  if (/\.qx[pd]$/i.test(name)) return "QUARK";
  if (/\.zip$/i.test(name)) return "BUNDLE";
  if (/\.txt$/i.test(name)) return "TEXT";
  return "PDF";
}

export const createFileInput = z.strictObject({
  name: z.string().trim().max(200).regex(/\.(pdf|qxp|qxd|zip|txt)$/i, "PDF, Quark, ZIP या TXT फ़ाइल चुनें"),
  size: z.number().int().positive(),
  exportForId: z.number().int().positive().optional(),
  intakeMetadata: z.strictObject({
    quarkVersion: z.string().trim().max(80).optional(),
    operatingSystem: z.string().trim().max(80).optional(),
    layout: z.string().trim().max(120).optional(),
    autoDivide: z.boolean().optional(),
  }).optional(),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/).transform((s) => s.toLowerCase()).optional(),
}).superRefine(({ name, size, exportForId }, ctx) => {
  const kind = intakeKind(name);
  const max = kind === "QUARK" ? MAX_QUARK_BYTES : kind === "TEXT" ? 5 * 1024 * 1024 : MAX_PDF_BYTES;
  if (size > max) ctx.addIssue({ code: "custom", path: ["size"], message: "फ़ाइल का आकार सीमा से बड़ा है" });
  if (exportForId && kind !== "PDF") ctx.addIssue({ code: "custom", path: ["name"], message: "Quark के साथ PDF जोड़ें" });
});

export const pageLabelsInput = z.strictObject({
  expectedVersion,
  pages: z.array(z.strictObject({
    pageNumber: z.number().int().positive(),
    printLabel: z.string().trim().max(32).nullable(),
  })).min(1).max(200),
});

export const previewAsset = z.union([
  z.strictObject({ kind: z.literal("pdf") }),
  z.strictObject({ kind: z.enum(["preview", "thumb"]), page: z.number().int().min(1).max(2147483647) }),
]);
