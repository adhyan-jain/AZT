import { z } from "zod";
import { idInput } from "@/modules/operations/schemas";

const subject = z.number().int().positive().max(2147483647);
export const eventInput = z.discriminatedUnion("metric", [
  z.strictObject({ metric: z.enum(["issue_open", "download"]), issueId: subject }),
  z.strictObject({ metric: z.literal("page_read"), issueId: subject, page: z.number().int().min(1).max(10000) }),
  z.strictObject({ metric: z.literal("story_read"), storyId: subject }),
  z.strictObject({ metric: z.literal("share_click"), target: z.enum(["story", "issue"]), id: subject,
    channel: z.enum(["whatsapp", "native", "copy"]) }),
  z.strictObject({ metric: z.literal("empty_search"), term: z.string().trim().min(1).max(160) }),
  z.strictObject({ metric: z.literal("returning_readership"), returning: z.boolean() }),
]);

export const rangeInput = z.object({
  from: z.iso.date().optional(), to: z.iso.date().optional(), page: idInput.optional(),
}).refine((range) => !range.from || !range.to || range.from <= range.to, { path: ["to"], message: "आखिरी तारीख सही चुनें" });

export const normalizeTerm = (term: string) => {
  const value = term.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
  return value && /^[\p{L}\p{M}\p{Nd} .'-]+$/u.test(value)
    && !/\p{Nd}{1,3}(?:\.\p{Nd}{1,3}){3}/u.test(value)
    && (value.match(/\p{Nd}/gu)?.length ?? 0) <= 6 ? value : null;
};
