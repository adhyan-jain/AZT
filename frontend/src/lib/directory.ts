export const listingKinds = { PERSON: "व्यक्ति", ORGANISATION: "संस्था", BUSINESS: "कारोबार" };
export const listingFields = { NAME: "नाम", DESCRIPTION: "जानकारी", COMMUNITY: "समाज", LOCALITY: "मोहल्ला", WEBSITE: "वेबसाइट", PHOTO: "तस्वीर" };
export type FieldKey = keyof typeof listingFields;
export type PublicListing = {
  slug: string;
  kind: keyof typeof listingKinds;
  fields: Partial<Record<Exclude<FieldKey, "PHOTO">, string>>;
  photo: { url: string; alt: string } | null;
};
