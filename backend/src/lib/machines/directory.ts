import type { ListingState } from "@/generated/prisma/client";

export const LISTING_TRANSITIONS: Record<ListingState, readonly ListingState[]> = {
  DRAFT: ["REVIEW", "WITHDRAWN"],
  REVIEW: ["DRAFT", "LIVE", "WITHDRAWN"],
  LIVE: ["WITHDRAWN"],
  EXPIRED: ["DRAFT", "WITHDRAWN"],
  WITHDRAWN: ["DRAFT"],
};
