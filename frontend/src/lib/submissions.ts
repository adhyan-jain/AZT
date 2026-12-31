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
  NEWS: { heading: "Send News", intro: "अपने समाज या इलाके की खबर भेजें। छापने से पहले हमारी टीम आपसे बात करेगी।", send: "समाचार भेजें", sent: "आपका समाचार मिल गया।" },
  CORRECTION: { heading: "Report a Correction", intro: "गलती बताने के लिए धन्यवाद। सुधार छपने पर खबर के ऊपर तारीख के साथ दिखेगा।", send: "सुधार भेजें", sent: "आपका सुधार मिल गया।" },
  CONTACT: { heading: "Send a Message", intro: "", send: "संदेश भेजें", sent: "आपका संदेश मिल गया।" },
  LISTING: { heading: "Update a Directory Entry", intro: "बताएँ कि किस जानकारी में बदलाव चाहिए।", send: "बदलाव भेजें", sent: "आपका अनुरोध मिल गया।" },
  ADVERTISING: { heading: "Advertise", intro: "अख़बार में जगह चुनें। दर और तारीख हम संपर्क करने पर बताएँगे।", send: "जानकारी भेजें", sent: "आपकी जानकारी मिल गई।" },
};

export const photoFormats = ["image/jpeg", "image/png", "image/webp"];
const fileRules = {
  photos: { max: 6, mb: 10, format: /\.(?:jpe?g|png|webp)$/i, label: "तस्वीरें" },
  voice: { max: 1, mb: 25, format: /\.(?:webm|ogg|oga|m4a|mp3|wav)$/i, label: "आवाज़ की फ़ाइलें" },
  clip: { max: 1, mb: 60, format: /\.mp4$/i, label: "वीडियो" },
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
  require("name", "अपना नाम लिखें।");
  const phone = values.phone?.trim();
  const email = values.email?.trim();
  if (!phone && !email) errors.phone = "मोबाइल नंबर या ईमेल लिखें।";
  if (phone && !/^(?:\+91[ -]?)?\d{10}$/.test(phone)) errors.phone = "10 अंकों का सही मोबाइल नंबर लिखें।";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "सही ईमेल लिखें।";
  if (kind === "NEWS" || kind === "EVENT" || kind === "CONTACT") require("title", "शीर्षक लिखें।");
  if (kind !== "ADVERTISING") require("body", "जानकारी लिखें।");
  if (kind === "EVENT") require("locality", "कार्यक्रम की जगह लिखें।");
  if (kind === "LISTING") require("listingReference", "निर्देशिका का नाम या संदर्भ लिखें।");
  if (kind === "CORRECTION") {
    require("correctionKind", "गलती का प्रकार चुनें।");
    require("printed", "बताएँ कि अभी क्या छपा है।");
    if (values.page && !/^[1-9]\d{0,5}$/.test(values.page)) errors.page = "सही पृष्ठ संख्या लिखें।";
  }
  if (kind === "ADVERTISING") require("adSize", "विज्ञापन का आकार चुनें।");
  if (values.consent !== "true") errors.consent = "जानकारी भेजने की सहमति दें।";
  if (values.whatsappOk === "true" && (!phone || values.contactPermission !== "true")) {
    errors.whatsappOk = "मोबाइल नंबर लिखें और संपर्क की अनुमति दें।";
  }
  if (files.photos?.length && values.photoPermission !== "true") errors.photoPermission = "तस्वीरों की अनुमति की पुष्टि करें।";
  for (const [name, rule] of Object.entries(fileRules) as [FileField, (typeof fileRules)[FileField]][]) {
    const selected = files[name] ?? [];
    if (selected.length > rule.max) errors[name] = `${rule.max} तक ${rule.label} चुनें।`;
    else if (selected.some((file) => file.size > rule.mb * 1024 * 1024 || !rule.format.test(file.name))) {
      errors[name] = `सही प्रकार की ${rule.mb} MB तक की फ़ाइल चुनें।`;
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
