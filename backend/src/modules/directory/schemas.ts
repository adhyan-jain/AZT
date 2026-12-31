import { z } from "zod";

export const directoryInput = z.object({
  title: z.string().trim().min(1),
  slug: z.string().trim().optional(),
  description: z.string().nullish(),
  releaseDate: z.union([z.literal(""), z.string().pipe(z.coerce.date())]).nullish(),
  pdfUrl: z.string().trim().min(1),
});
export const directoryUpdate = directoryInput.partial().extend({ pdfUrl: directoryInput.shape.pdfUrl.nullish() });
