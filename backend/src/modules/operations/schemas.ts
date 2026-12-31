import { z } from "zod";

export const idInput = z.coerce.number().int().positive().max(2147483647);
export const mediaName = z.string().regex(/^[a-f0-9-]{36}\.(webp|mp4|vtt|pdf)$/);
const shortText = z.string().trim().max(120);

export const dateRange = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
  .refine((range) => !range.from || !range.to || range.from <= range.to, { path: ["to"], message: "आखिरी तारीख सही चुनें" });

export const auditFilter = z.object({
  actor: idInput.optional(), action: shortText.optional(), object: shortText.optional(),
  q: shortText.optional(), before: idInput.optional(), ...dateRange.shape,
}).refine((range) => !range.from || !range.to || range.from <= range.to, { path: ["to"], message: "आखिरी तारीख सही चुनें" });

export const jobStatus = z.enum(["QUEUED", "RUNNING", "SUCCEEDED", "DEAD", "CANCELLED"]);
export const jobFilter = z.object({ state: jobStatus.optional(), kind: shortText.optional(), before: idInput.optional() });
export const confirmation = z.strictObject({ confirmation: z.string().min(1).max(120) });
export const extractionSettings = z.strictObject({
  version: idInput,
  issueDay: z.number().int().min(1).max(28),
  ocrWorkers: z.number().int().min(1).max(8),
  cacheDays: z.number().int().min(1).max(365),
  analyticsDays: z.number().int().min(1).max(365).optional(),
  cachePruneLimit: z.number().int().min(1).max(10000),
  dailyExtractionJobs: z.number().int().min(1).max(10000),
  publicAnalytics: z.boolean(),
  cmsNotifications: z.boolean(),
});
export const pruneInput = z.strictObject({ limit: z.number().int().min(1).max(10000) });
