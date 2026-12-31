export const eventKinds = { EVENT: "कार्यक्रम", COMPETITION: "प्रतियोगिता" };
export const eventStates = {
  DRAFT: "ड्राफ़्ट", PUBLISHED: "प्रकाशित", POSTPONED: "स्थगित", CANCELLED: "रद्द", COMPLETED: "पूरा",
};
export const entryStates = {
  PENDING: "समीक्षा बाकी", ACCEPTED: "स्वीकृत", WAITLISTED: "प्रतीक्षा सूची", DECLINED: "अस्वीकृत",
  ATTENDED: "उपस्थित", WITHDRAWN: "वापस लिया",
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
  story: { slug: string; title: string } | null;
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
const shortDate = new Intl.DateTimeFormat("hi-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" });
const dateTime = new Intl.DateTimeFormat("hi-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short" });
export const localEventDate = (value: string) => date.format(new Date(value));
export const showEventDate = (value: string, allDay = false) => (allDay ? shortDate : dateTime).format(new Date(value));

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
  if (!values.participantName?.trim()) errors.participantName = "नाम लिखें";
  if (!values.locality?.trim()) errors.locality = "इलाका लिखें";
  const phoneValid = (phone: string) => /^\+?[0-9]{7,15}$/.test(phone.replace(/[\s()-]/g, ""));
  if (!values.phone?.trim() && !values.email?.trim()) errors.phone = "फ़ोन या ईमेल दें";
  if (values.phone?.trim() && !phoneValid(values.phone)) errors.phone = "सही फ़ोन नंबर दें";
  if (values.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = "सही ईमेल दें";
  const age = registrationAge(values.dateOfBirth ?? "", startsAt);
  if (bands.length) {
    if (age === undefined || age < 0 || values.dateOfBirth > today) errors.dateOfBirth = "सही जन्म तारीख दें";
    else if (!bands.some(({ minAge, maxAge }) => age >= minAge && age <= maxAge)) errors.dateOfBirth = "इस उम्र के लिए कोई वर्ग नहीं है";
  } else if (values.isMinor !== "yes" && values.isMinor !== "no") errors.isMinor = "उम्र की पुष्टि करें";
  const minor = bands.length ? age !== undefined && age >= 0 && age < 18 : values.isMinor === "yes";
  if (minor) {
    if (!values.guardianName?.trim()) errors.guardianName = "अभिभावक का नाम दें";
    if (!values.guardianPhone || !phoneValid(values.guardianPhone)) errors.guardianPhone = "अभिभावक का सही फ़ोन दें";
    if (values.guardianConsent !== "on") errors.guardianConsent = "अभिभावक की सहमति दें";
  }
  return errors;
}

export function validateCredentials(reference: string, code: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!/^AZT-E[23456789A-HJ-NP-Z]{8}$/i.test(reference.trim())) errors.reference = "सही पंजीकरण संदर्भ दें";
  if (!/^[A-Za-z0-9_-]{43}$/.test(code.trim())) errors.code = "पूरा निजी कोड दें";
  return errors;
}
