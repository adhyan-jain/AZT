import { z } from "zod";
import { GRANTABLE_ROLES } from "@/policy";

const email = z.string().trim().min(1).max(254);

export const reasonInput = z.strictObject({ reason: z.string().trim().min(1).max(500) });

export const roleInput = z.strictObject({
  email,
  role: z.enum(["ADMIN", "VIEWER"]),
  overrideUnverifiedEmail: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});
export const statusInput = z.strictObject({
  email,
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  reason: z.string().trim().max(500).optional(),
});

const roleScope = z.strictObject({
  roleKey: z.enum(GRANTABLE_ROLES),
  scopeType: z.enum(["GLOBAL", "EDITION", "REGION", "COMMUNITY", "CATEGORY", "CHANNEL"]),
  scopeId: z.string().trim().min(1).max(200).nullish(),
  ...reasonInput.shape,
});
const scopeMatches = (input: z.infer<typeof roleScope>) => (input.scopeType === "GLOBAL") === (input.scopeId == null);
const scopeError = { path: ["scopeId"], message: "इस दायरे की आईडी सही नहीं है" };

export const grantInput = roleScope.extend({
  effect: z.enum(["ALLOW", "DENY"]),
  expiresAt: z.iso.datetime({ offset: true }).pipe(z.coerce.date()).nullish(),
}).refine(scopeMatches, scopeError);

export const invitationInput = roleScope.extend({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
}).refine(scopeMatches, scopeError);
