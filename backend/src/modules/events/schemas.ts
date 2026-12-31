import { z } from "zod";
import { ApiError } from "@/lib/errors";

export const id = z.coerce.number().int().positive().max(2147483647);
const version = z.number().int().positive();
const text = (max: number) => z.string().trim().normalize().max(max);
const required = (max: number) => text(max).min(1);
const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const int = z.number().int().positive().max(2147483647);
const capacity = int.nullable();
const ids = z.array(int).max(100).refine((items) => new Set(items).size === items.length);
const kind = z.enum(["EVENT", "COMPETITION"]);
const state = z.enum(["DRAFT", "PUBLISHED", "POSTPONED", "CANCELLED", "COMPLETED"]);
const time = z.enum(["upcoming", "past"]);

export const eventList = z.object({
  time: time.default("upcoming"),
  kind: kind.optional(),
  community: required(120).optional(),
  region: required(120).optional(),
  page: id.max(100_000).default(1),
  limit: id.max(100).default(20),
});

export const adminList = eventList.omit({ community: true, region: true }).extend({
  time: time.optional(),
  q: text(120).optional(),
  state: state.optional(),
  deleted: z.enum(["true", "false"]).default("false"),
});

const ageBand = z.object({
  id: int.optional(),
  label: required(100),
  minAge: z.number().int().min(0).max(130),
  maxAge: z.number().int().min(0).max(130),
  capacity: capacity.optional(),
});

export const schedule = z.object({
  startsAt: dateTime,
  endsAt: dateTime.nullable(),
  allDay: z.boolean(),
});

const details = schedule.partial({ endsAt: true, allDay: true }).extend({
  title: required(200),
  kind,
  summary: required(600),
  body: text(100_000).optional(),
  venue: required(200),
  address: required(400),
  mapUrl: z.url({ protocol: /^https$/ }).max(2000)
    .transform((value) => new URL(value))
    .refine((url) => !url.username && !url.password)
    .transform((url) => url.href).nullable().optional(),
  organiser: required(200),
  registrationOpensAt: dateTime.nullable().optional(),
  registrationClosesAt: dateTime.nullable().optional(),
  capacity: capacity.optional(),
  waitlistEnabled: z.boolean().optional(),
  rules: text(15_000).optional(),
  contact: text(500).nullable().optional(),
  communityIds: ids.optional(),
  regionIds: ids.optional(),
  storyId: int.nullable().optional(),
  coverAssetId: z.uuid().nullable().optional(),
  ageBands: z.array(ageBand).max(30).optional(),
});

export const create = details.strict();
export const update = details.partial().extend({ expectedVersion: version }).strict();
export const versioned = z.object({ expectedVersion: version }).strict();
export const eventAction = z.enum(["publish", "open", "close", "reschedule", "postpone", "cancel", "complete", "delete", "restore", "approve-results", "approve-gallery"]);
export const reason = versioned.extend({ reason: required(500) });
export const reschedule = reason.extend(schedule.shape);
export const assetKind = z.enum(["COVER", "GALLERY"]);

const phone = text(30).transform((value) => value.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+?[0-9]{7,15}$/));
const honey = z.string().max(200).optional();
export const register = z.object({
  participantName: required(160),
  dateOfBirth: z.iso.date().optional(),
  isMinor: z.boolean().optional(),
  phone: phone.optional(),
  email: z.email().max(254).transform((value) => value.toLowerCase()).optional(),
  locality: required(160),
  guardianName: required(160).optional(),
  guardianPhone: phone.optional(),
  guardianConsent: z.boolean().optional(),
  guardianConsentVersion: z.string().optional(),
  publishResultConsent: z.boolean().default(false),
  publishPhotoConsent: z.boolean().default(false),
  website: honey,
}).strict();

export const credentials = z.object({
  reference: z.string().trim().toUpperCase().max(80),
  code: z.string().trim().max(100),
  website: honey,
});
export function credentialInput(body: unknown) {
  const input = credentials.safeParse(body);
  if (!input.success) throw badCredentials();
  return input.data;
}
export const badCredentials = () => new ApiError("NOT_FOUND", "The reference or code is incorrect", "संदर्भ या कोड सही नहीं है");

export const consent = credentials.extend({
  publishResultConsent: z.boolean(),
  publishPhotoConsent: z.boolean(),
}).strict();

export const entryAction = z.enum(["accept", "waitlist", "decline", "attend", "withdraw", "duplicate", "result", "redact"]);
export const entryChange = versioned.extend({ note: text(1000).nullable().optional() });
export const markDuplicate = entryChange.extend({ duplicateOfId: int });
export const setResult = entryChange.extend({ resultRank: int.nullable(), resultText: text(1000).nullable() });
export const bulk = z.object({
  action: z.enum(["accept", "decline"]),
  items: z.array(versioned.extend({ id: int })).min(1).max(50)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
}).strict();

export const photo = versioned.extend({
  assetId: z.uuid(),
  caption: text(500),
  credit: text(200),
  altText: required(300),
  order: z.number().int().min(0).max(10000),
  entryIds: ids,
});

export function invalid(path: string, messageHi: string): never {
  throw new ApiError("VALIDATION", undefined, messageHi, [{ path, message: messageHi }]);
}
