import type { Band, EntryState, EventListItem, EventState, Taxon } from "@/lib/events";

export type StaffListEvent = EventListItem & { id: number; version: number; deletedAt: string | null; _count: { entries: number } };
export type StaffBand = Pick<Band, "label" | "minAge" | "maxAge"> & { id: number; capacity: number | null };
export type Entry = {
  id: number; version: number; state: EntryState; reference: string; participantName: string; dateOfBirth: string | null;
  ageBandId: number | null; isMinor: boolean; phone: string | null; email: string | null; locality: string;
  guardianName: string | null; guardianPhone: string | null; guardianConsentAt: string | null;
  publishResultConsentAt: string | null; publishPhotoConsentAt: string | null;
  note: string | null; waitlistedAt: string | null; resultRank: number | null; resultText: string | null;
  redactedAt: string | null; duplicateOfId: number | null; actions: Record<EntryState, string | null>; transitionTargets: EntryState[];
};
export type Photo = {
  id: number; assetId: string; url: string; caption: string; credit: string; altText: string; order: number;
  entryIds: number[]; cleared: boolean;
};
export type StaffEvent = Omit<StaffListEvent, "_count"> & {
  body: string; mapUrl: string | null; rules: string; contact: string | null; capacity: number | null;
  registrationOpen: boolean; registrationOpensAt: string | null; registrationClosesAt: string | null; waitlistEnabled: boolean;
  coverAssetId: string | null; mediaUploadAllowed: boolean; storyId: number | null; communities: Taxon[]; regions: Taxon[]; ageBands: StaffBand[];
  entries: Entry[]; photos: Photo[]; resultsApprovedAt: string | null; galleryApprovedAt: string | null;
  nextWaitlisted: { id: number; participantName: string } | null;
};
export type Saved = {
  id: number; slug: string; version: number; state: EventState;
  heldBack?: number[] | { photoId: number; entryIds: number[] }[];
};
