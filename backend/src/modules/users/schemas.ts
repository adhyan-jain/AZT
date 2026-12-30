import { z } from "zod";

const email = z.string().trim().min(1, "Email is required");

export const roleInput = z.strictObject({
  email,
  role: z.enum(["ADMIN", "VIEWER"]),
  // Promote an account whose address was never proven. There is no email
  // service, so an admin vouches for it, with a reason.
  overrideUnverifiedEmail: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});
export const statusInput = z.strictObject({
  email,
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  reason: z.string().trim().max(500).optional(),
});
