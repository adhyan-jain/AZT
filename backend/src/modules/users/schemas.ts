import { z } from "zod";

const email = z.string().trim().min(1, "Email is required");

export const roleInput = z.strictObject({ email, role: z.enum(["ADMIN", "VIEWER"]) });
export const statusInput = z.strictObject({
  email,
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  reason: z.string().trim().max(500).optional(),
});
