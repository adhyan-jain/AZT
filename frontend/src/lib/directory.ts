export const listingKinds = { PERSON: "Person", ORGANISATION: "Organisation", BUSINESS: "Business" };
export const listingFields = { NAME: "Name", DESCRIPTION: "Details", COMMUNITY: "Community", LOCALITY: "Locality", WEBSITE: "Website", PHOTO: "Photo" };
export type FieldKey = keyof typeof listingFields;
export type PublicListing = {
  slug: string;
  kind: keyof typeof listingKinds;
  fields: Partial<Record<Exclude<FieldKey, "PHOTO">, string>>;
  photo: { url: string; alt: string } | null;
};
