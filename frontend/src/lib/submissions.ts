export const kinds = {
  NEWS: "समाचार",
  EVENT: "कार्यक्रम",
  CORRECTION: "सुधार",
  LISTING: "निर्देशिका",
  CONTACT: "संपर्क",
  ADVERTISING: "विज्ञापन",
};
export type Kind = keyof typeof kinds;
export type FormKind = Exclude<Kind, "EVENT">;

export const states = {
  RECEIVED: "मिल गया",
  SCREENING: "शुरुआती जाँच",
  ASSIGNED: "सौंप दिया",
  VERIFYING: "पुष्टि चल रही है",
  NEEDS_DETAILS: "और जानकारी चाहिए",
  CONVERTED: "मसौदा बन गया",
  RESOLVED: "निपट गया",
  DUPLICATE: "दोबारा भेजा गया",
  SPAM: "स्पैम",
  REJECTED: "नामंज़ूर",
  WITHDRAWN: "वापस लिया",
};
export type State = keyof typeof states;

export const actions = {
  assign: "सौंपें",
  "request-details": "और जानकारी माँगें",
  note: "निजी टिप्पणी जोड़ें",
  duplicate: "मूल संदेश से जोड़ें",
  convert: "खबर का मसौदा बनाएँ",
  reopen: "फिर खोलें",
  redact: "निजी जानकारी हटाएँ",
};
export type Action = keyof typeof actions;
export type Transition = "SCREENING" | "VERIFYING" | "RESOLVED" | "SPAM" | "REJECTED" | "ASSIGNED" | "NEEDS_DETAILS";
export const transitionLabels: Record<Transition, string> = {
  SCREENING: "शुरुआती जाँच करें",
  VERIFYING: "पुष्टि शुरू करें",
  RESOLVED: "निपटाएँ",
  SPAM: "स्पैम मानें",
  REJECTED: "नामंज़ूर करें",
  ASSIGNED: "सौंपें",
  NEEDS_DETAILS: "और जानकारी माँगें",
};

export type Message = { direction: "FROM_SENDER" | "TO_SENDER" | "INTERNAL"; text: string; createdAt: string };
export type PublicStatus = { state: string; messages: (Omit<Message, "direction"> & { direction: "FROM_SENDER" | "TO_SENDER" })[] };
export type ReceiptCredentials = { reference: string; followUpCode: string };

export const copy = {
  NEWS: { heading: "Send News", intro: "Send news from your community or neighbourhood. Our team will speak with you before publishing.", send: "Send news", sent: "Your news has been received." },
  CORRECTION: { heading: "Report a Correction", intro: "Thank you for reporting an error. Once published, the correction will appear at the top of the story with its date.", send: "Send correction", sent: "Your correction has been received." },
  CONTACT: { heading: "Send a Message", intro: "", send: "Send message", sent: "Your message has been received." },
  LISTING: { heading: "Update a Directory Entry", intro: "Tell us which details need to be updated.", send: "Send update", sent: "Your request has been received." },
  ADVERTISING: { heading: "Advertise", intro: "Choose an ad size in the newspaper. We will share rates and dates when we contact you.", send: "Send enquiry", sent: "Your enquiry has been received." },
};

export const photoFormats = ["image/jpeg", "image/png", "image/webp"];
const fileRules = {
  photos: { max: 6, mb: 10, format: /\.(?:jpe?g|png|webp)$/i, label: "photos" },
  voice: { max: 1, mb: 25, format: /\.(?:webm|ogg|oga|m4a|mp3|wav)$/i, label: "audio files" },
  clip: { max: 1, mb: 60, format: /\.mp4$/i, label: "videos" },
};
export type FileField = keyof typeof fileRules;
type FileInfo = { name: string; size: number };
export type FormErrors = Record<string, string>;
export type Draft = Record<string, string>;
const safeDraftFields = [
  "kind", "name", "title", "topic", "body", "locality", "eventDate", "articleSlug", "page", "correctionKind",
  "printed", "listingReference", "adSize", "adIssue", "consent", "contactPermission", "whatsappOk", "photoPermission",
];

export function savedDraft(values: Draft): Draft {
  return Object.fromEntries(safeDraftFields.flatMap((key) => typeof values[key] === "string" ? [[key, values[key]]] : []));
}

export function validateSubmission(kind: Kind, values: Draft, files: Partial<Record<FileField, readonly FileInfo[]>>): FormErrors {
  const errors: FormErrors = {};
  const require = (field: string, message: string) => {
    if (!values[field]?.trim()) errors[field] = message;
  };
  require("name", "Enter your name.");
  const phone = values.phone?.trim();
  const email = values.email?.trim();
  if (!phone && !email) errors.phone = "Enter a mobile number or email.";
  if (phone && !/^(?:\+91[ -]?)?\d{10}$/.test(phone)) errors.phone = "Enter a valid 10-digit mobile number.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  if (kind === "NEWS" || kind === "EVENT" || kind === "CONTACT") require("title", "Enter a title.");
  if (kind !== "ADVERTISING") require("body", "Enter details.");
  if (kind === "EVENT") require("locality", "Enter the event venue.");
  if (kind === "LISTING") require("listingReference", "Enter the directory name or reference.");
  if (kind === "CORRECTION") {
    require("correctionKind", "Choose the type of error.");
    require("printed", "Tell us what is currently printed.");
    if (values.page && !/^[1-9]\d{0,5}$/.test(values.page)) errors.page = "Enter a valid page number.";
  }
  if (kind === "ADVERTISING") require("adSize", "Choose an ad size.");
  if (values.consent !== "true") errors.consent = "Please consent to sending this information.";
  if (values.whatsappOk === "true" && (!phone || values.contactPermission !== "true")) {
    errors.whatsappOk = "Enter a mobile number and give permission to contact you.";
  }
  if (files.photos?.length && values.photoPermission !== "true") errors.photoPermission = "Confirm permission for the photos.";
  for (const [name, rule] of Object.entries(fileRules) as [FileField, (typeof fileRules)[FileField]][]) {
    const selected = files[name] ?? [];
    if (selected.length > rule.max) errors[name] = `Choose up to ${rule.max} ${rule.label}.`;
    else if (selected.some((file) => file.size > rule.mb * 1024 * 1024 || !rule.format.test(file.name))) {
      errors[name] = `Choose a valid file up to ${rule.mb} MB.`;
    }
  }
  return errors;
}

export function correctionSlug(value = "") {
  const input = value.trim();
  if (!input) return "";
  try {
    const path = /^(?:https?:\/\/[^/]+)?\/articles\/([^/?#]+)\/?(?:[?#].*)?$/.exec(input);
    if (path) return decodeURIComponent(path[1]);
  } catch {
    return "";
  }
  return /^[^\s/?#]+$/.test(input) ? input : "";
}
