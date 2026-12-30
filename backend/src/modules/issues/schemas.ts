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
};

const expectedVersion = z.number().int().positive();

export const createIssueInput = z.strictObject({ ...fields, slug: z.string().trim().min(1).max(200).optional() });
export const patchIssueInput = z.strictObject({ ...z.object(fields).partial().shape, expectedVersion });
export const coverInput = z.strictObject({ pageNumber: z.number().int().positive(), expectedVersion });
export const approveInput = z.strictObject({
  fileId: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  clearedWholeFile: z.literal(true),
  expectedVersion,
});
export const releaseInput = z.strictObject({ expectedVersion: expectedVersion.optional() });
export const withdrawInput = z.strictObject({
  reason: z.string().trim().min(1).max(500),
  expectedVersion: expectedVersion.optional(),
});

export const MAX_PDF_BYTES = 500 * 1024 * 1024;
export const PART_BYTES = 5 * 1024 * 1024;

export const createFileInput = z.strictObject({
  name: z.string().trim().max(200).regex(/\.pdf$/i, "Only PDF files are accepted"),
  size: z.number().int().positive().max(MAX_PDF_BYTES),
  sha256: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .transform((s) => s.toLowerCase())
    .optional(),
});
