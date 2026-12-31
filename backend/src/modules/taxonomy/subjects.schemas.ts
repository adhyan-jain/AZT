import { z } from "zod";

export const subjectKind = z.enum(["PERSON", "ORGANISATION", "PLACE", "TOPIC", "COMMUNITY"]);
const subjectSlug = z.string().trim().max(150).regex(/^[\p{L}\p{M}\p{N}_]+(?:-[\p{L}\p{M}\p{N}_]+)*$/u)
  .transform((value) => value.normalize("NFC").toLowerCase());
const text = (max: number) => z.string().trim().max(max).transform((value) => value.normalize("NFC"));
const id = z.number().int().positive().max(2147483647);
const date = z.iso.date().transform((value) => new Date(`${value}T00:00:00Z`));
const affiliation = z.strictObject({
  organisationId: id, role: text(150).pipe(z.string().min(1)), startsOn: date, endsOn: date.nullable(),
  evidence: text(1500).pipe(z.string().min(1)),
}).refine((item) => !item.endsOn || item.endsOn >= item.startsOn, { path: ["endsOn"], message: "तारीखें सही क्रम में लिखें" });
export const subjectInput = z.strictObject({
  kind: subjectKind, slug: subjectSlug, name: text(150).pipe(z.string().min(1)), description: text(4000),
  aliases: z.array(text(150).pipe(z.string().min(1))).max(30).transform((values) => [...new Set(values)]),
  nameEn: text(150).optional(), descriptionEn: text(4000).optional(),
  affiliations: z.array(affiliation).max(30).optional(),
  placeKind: z.enum(["DELHI_ZONE", "LOCALITY", "NCR_TOWN"]).nullable(),
  parentId: id.nullable(), hidden: z.boolean(), order: z.number().int().min(0).max(10000),
  expectedVersion: z.number().int().min(0),
}).refine(({ kind, placeKind }) => kind === "PLACE" || placeKind === null, { path: ["placeKind"], message: "यह चुनाव सिर्फ जगह के लिए है" })
  .refine(({ kind, affiliations }) => !affiliations?.length || kind === "PERSON", { path: ["affiliations"], message: "यह जानकारी व्यक्ति के लिए है" })
  .refine(({ kind, parentId }) => !parentId || kind === "PLACE" || kind === "PERSON", { path: ["parentId"], message: "ऊपर का नाम सिर्फ व्यक्ति या जगह के लिए चुनें" });

export const subjectList = z.object({
  kind: subjectKind.optional(), q: text(150).default(""), page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const subjectMove = z.strictObject({ targetId: id, expectedVersion: id, targetVersion: id });
export const subjectUndo = z.strictObject({ expectedVersion: id });
