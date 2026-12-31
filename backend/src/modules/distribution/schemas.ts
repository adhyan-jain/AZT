import { z } from "zod";

export const feedScope = z.enum(["STORIES", "ISSUES", "BOTH"]);
export const createTokenInput = z.strictObject({
  label: z.string().trim().min(1, "टोकन का नाम लिखें").max(80, "नाम 80 अक्षरों तक रखें"),
  scope: feedScope,
});

const limit = z.coerce.number({ error: "पन्ने की गिनती 1 से 100 तक रखें" }).int({ error: "पूरी संख्या लिखें" })
  .min(1, "पन्ने में कम से कम 1 रिकॉर्ड रखें").max(100, "पन्ने में 100 तक रिकॉर्ड रखें").default(50);
export const feedQuery = z.strictObject({
  limit,
  cursor: z.string().regex(/^(STORY|ISSUE):[1-9]\d{0,9}$/, "फ़ीड से मिला कर्सर दें")
    .refine((value) => Number(value.split(":")[1]) <= 2147483647, "फ़ीड से मिला कर्सर दें").optional(),
});
const changeCursor = z.string().regex(/^(0|[1-9]\d{0,18})$/, "बदलावों की फ़ीड से मिला कर्सर दें")
  .refine((value) => value.length < 19 || value <= "9223372036854775807", "बदलावों की फ़ीड से मिला कर्सर दें");
export const changesQuery = z.strictObject({ limit, cursor: changeCursor.default("0") });

const date = z.iso.datetime();
const id = z.number().int().positive();
const kind = z.enum(["STORY", "ISSUE"]);
const media = z.object({ url: z.url(), rights: z.literal("CLEARED"), expiresAt: date.nullable() });
const liveFields = {
  id, status: z.literal("LIVE"), canonicalUrl: z.url(), title: z.string(), summary: z.string().nullable(),
  publishedAt: date.nullable(), media: z.array(media), corrected: z.boolean(),
};
const classification = z.object({ regions: z.array(id), communities: z.array(id), categories: z.array(id), tags: z.array(id) });
export const liveItem = z.discriminatedUnion("kind", [
  z.object({ ...liveFields, kind: z.literal("STORY"), classification, revision: id.nullable() }),
  z.object({ ...liveFields, kind: z.literal("ISSUE"), classification: z.object({ special: z.boolean() }),
    startDate: date.nullable(), endDate: date.nullable(), issueNo: z.int().nullable(), revision: changeCursor.nullable() }),
]);
const withdrawn = z.object({ id, status: z.literal("WITHDRAWN") });
const cursor = z.string();
export const feedResponse = z.object({ data: z.array(liveItem), nextCursor: cursor.nullable(), changeCursor });
export const changesResponse = z.object({
  data: z.array(z.object({
    cursor: changeCursor, kind, action: z.enum(["PUBLISH", "UPDATE", "WITHDRAW", "RIGHTS_REVOKED"]),
    occurredAt: date, item: z.union([liveItem, withdrawn]),
  })),
  nextCursor: changeCursor, hasMore: z.boolean(),
});
const tokenView = z.object({ id, label: z.string(), scope: feedScope, createdAt: date, revokedAt: date.nullable() });
export const tokensResponse = z.object({ data: z.array(tokenView) });
export const createTokenResponse = z.object({ data: tokenView.extend({ token: z.string() }) });
export const revokeTokenResponse = z.object({ data: tokenView });
