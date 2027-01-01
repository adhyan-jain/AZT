import { formatDateTime } from "./issues.ts";

export const eventKinds = { EVENT: "Event", COMPETITION: "Competition" };
export const eventStates = {
  DRAFT: "Draft", PUBLISHED: "Published", POSTPONED: "Postponed", CANCELLED: "Cancelled", COMPLETED: "Completed",
};
export const entryStates = {
  PENDING: "Under review", ACCEPTED: "Accepted", WAITLISTED: "Waitlisted", DECLINED: "Declined",
  ATTENDED: "Attended", WITHDRAWN: "Withdrawn",
};

export type EventKind = keyof typeof eventKinds;
export type EventState = keyof typeof eventStates;
export type EntryState = keyof typeof entryStates;
export type Taxon = { id: number; name: string; slug: string };
export type Band = { label: string; minAge: number; maxAge: number; seatsLeft?: number };

export type EventListItem = {
  slug: string; kind: EventKind; state: EventState; title: string; summary: string; venue: string;
  address: string; organiser: string; startsAt: string; endsAt: string | null; allDay: boolean;
  publicNote: string | null; coverUrl: string | null;
};

export type PublicEvent = EventListItem & {
  body: string; mapUrl: string | null; rules: string; contact: string | null; ageBands: Band[];
  registration: { open: boolean; reason: string | null; opensAt: string | null; closesAt: string | null; waitlistEnabled: boolean; seatsLeft?: number };
  story: { id: number; slug: string; title: string } | null;
  communities: Omit<Taxon, "id">[]; regions: Omit<Taxon, "id">[];
  results: { name: string; ageBand: string | null; rank: number | null; locality: string }[];
  gallery: { caption: string; credit: string; altText: string; url: string }[];
};

export type Receipt = {
  event: { title: string; slug: string }; state: EntryState; publishResultConsent: boolean;
  publishPhotoConsent: boolean; canWithdraw: boolean;
};

export type List<T> = { data: T[]; total: number; page: number; limit: number };
export const eventHref = (slug: string) => `/events/${encodeURIComponent(slug)}`;
const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const shortDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" });
export const localEventDate = (value: string) => date.format(new Date(value));
export const showEventDate = (value: string, allDay = false) => allDay ? shortDate.format(new Date(value)) : formatDateTime(value, "long");

export type FieldErrors = Record<string, string>;

export function registrationAge(birth: string, startsAt: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return undefined;
  const parsed = new Date(birth);
  if (Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== birth) return undefined;
  const day = localEventDate(startsAt);
  return Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(day.slice(5) < birth.slice(5));
}

export function validateRegistration(values: Record<string, string>, startsAt: string, bands: Band[], today: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.participantName?.trim()) errors.participantName = "Enter name";
  if (!values.locality?.trim()) errors.locality = "Enter locality";
  const phoneValid = (phone: string) => /^\+?[0-9]{7,15}$/.test(phone.replace(/[\s()-]/g, ""));
  if (!values.phone?.trim() && !values.email?.trim()) errors.phone = "Enter phone or email";
  if (values.phone?.trim() && !phoneValid(values.phone)) errors.phone = "Enter a valid phone number";
  if (values.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = "Enter a valid email";
  const age = registrationAge(values.dateOfBirth ?? "", startsAt);
  if (bands.length) {
    if (age === undefined || age < 0 || values.dateOfBirth > today) errors.dateOfBirth = "Enter a valid date of birth";
    else if (!bands.some(({ minAge, maxAge }) => age >= minAge && age <= maxAge)) errors.dateOfBirth = "No category for this age";
  } else if (values.isMinor !== "yes" && values.isMinor !== "no") errors.isMinor = "Confirm age";
  const minor = bands.length ? age !== undefined && age >= 0 && age < 18 : values.isMinor === "yes";
  if (minor) {
    if (!values.guardianName?.trim()) errors.guardianName = "Enter parent or guardian name";
    if (!values.guardianPhone || !phoneValid(values.guardianPhone)) errors.guardianPhone = "Enter a valid guardian phone number";
    if (values.guardianConsent !== "on") errors.guardianConsent = "Confirm guardian consent";
  }
  return errors;
}

export function validateCredentials(reference: string, code: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!/^AZT-E[23456789A-HJ-NP-Z]{8}$/i.test(reference.trim())) errors.reference = "Enter a valid registration reference";
  if (!/^[A-Za-z0-9_-]{43}$/.test(code.trim())) errors.code = "Enter the full private code";
  return errors;
}
