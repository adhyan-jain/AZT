import { z } from "zod";
import { SubmissionKind, SubmissionState } from "@/generated/prisma/client";

const field = (max: number) => z.string({ error: "यह जानकारी लिखें।" }).trim().max(max, "जानकारी छोटी करें।");
const required = (max: number) => field(max).min(1, "यह भरना ज़रूरी है।");
const optional = (max: number) => field(max).optional().transform((value) => value || undefined);
const checked = z.enum(["true", "false"]).optional().transform((value) => value === "true");
const page = z.string({ error: "पृष्ठ संख्या लिखें।" }).trim().regex(/^\d{1,6}$/, "पृष्ठ संख्या लिखें।").transform(Number).pipe(z.number().int().positive());
const blank = z.literal("").transform(() => undefined);

export const CONSENT_VERSION = "submission-2026-12-31";
export const MIN_FILL_MS = 2_000;

export const createInput = z.object({
  kind: z.enum(SubmissionKind, { error: "संदेश का प्रकार चुनें।" }),
  name: required(120),
  phone: optional(24).refine((value) => !value || /^(?:\+91[ -]?)?\d{10}$/.test(value), "10 अंकों का सही मोबाइल नंबर लिखें।"),
  email: optional(254).refine((value) => !value || z.email().safeParse(value).success, "सही ईमेल लिखें।"),
  title: required(240),
  body: required(12_000),
  locality: optional(160),
  eventDate: z.iso.date({ error: "सही तारीख चुनें।" }).or(blank).optional(),
  articleSlug: optional(300),
  page: page.or(blank).optional(),
  listingReference: optional(240),
  whatsappOk: checked,
  contactPermission: checked,
  consent: z.literal("true", { error: "जानकारी भेजने की सहमति दें।" }),
  photoPermission: checked,
  website: z.string().optional(),
  startedAt: z.string().optional(),
}).superRefine((input, ctx) => {
  if (!input.phone && !input.email) ctx.addIssue({ code: "custom", path: ["phone"], message: "मोबाइल नंबर या ईमेल लिखें।" });
  if (input.whatsappOk && (!input.phone || !input.contactPermission)) {
    ctx.addIssue({ code: "custom", path: ["whatsappOk"], message: "मोबाइल नंबर लिखें और संपर्क की अनुमति दें।" });
  }
  if (input.kind === "EVENT" && !input.locality) {
    ctx.addIssue({ code: "custom", path: ["locality"], message: "कार्यक्रम की जगह लिखें।" });
  }
  if (input.kind === "LISTING" && !input.listingReference) {
    ctx.addIssue({ code: "custom", path: ["listingReference"], message: "निर्देशिका का नाम या संदर्भ लिखें।" });
  }
});

export const receiptInput = z.object({
  reference: z.string().trim().toUpperCase(),
  code: z.string().trim(),
});
export const senderText = required(4000);
const id = z.number().int().positive().max(2147483647);
export const routeId = z.string().regex(/^\d+$/).transform(Number).pipe(id);
export const versioned = z.object({ expectedVersion: id });
const reason = required(2000);
export const staffInputs = {
  assign: versioned.extend({ assignedToId: id }),
  transition: versioned.extend({ state: z.enum(["SCREENING", "VERIFYING", "RESOLVED", "SPAM", "REJECTED"]), reason: reason.optional() }),
  "request-details": versioned.extend({ text: senderText }),
  note: versioned.extend({ text: senderText }),
  duplicate: versioned.extend({ reference: z.string().trim().toUpperCase(), reason }),
  convert: versioned,
  reopen: versioned.extend({ reason }),
  redact: versioned.extend({ reason }),
};
export type StaffAction = keyof typeof staffInputs;

export const listInput = z.object({
  q: field(200).optional(),
  kind: z.enum(SubmissionKind).optional(),
  state: z.enum(SubmissionState).optional(),
  assignee: routeId.or(z.literal("mine")).or(z.literal("unassigned")).optional(),
  page: routeId.pipe(z.number().max(1_000_000)).optional().default(1),
  limit: routeId.pipe(z.number().max(100)).optional().default(25),
});
