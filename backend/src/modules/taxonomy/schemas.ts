import { z } from "zod";

export const taxonomyInput = z.object({
  name: z.string().trim().min(1),
  slug: z.string().trim().optional(),
});
