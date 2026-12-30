import { z } from "zod";

const email = z.string().trim().min(3).max(254);
// bcrypt reads at most 72 bytes; the upper bound only stops oversized bodies.
const password = z.string().min(1).max(1000);

export const registerInput = z.object({
  email,
  password: z.string().min(8, "Password must be at least 8 characters").max(1000),
  name: z.string().trim().max(200).optional(),
});
export const loginInput = z.object({ email, password });
export const googleInput = z.object({ idToken: z.string().min(1) });
export const codeInput = z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6 digit code") });
export const verifyInput = z.union([codeInput, z.object({ recoveryCode: z.string().min(8).max(64) })]);
export const idParam = z.coerce.number().int().positive();
