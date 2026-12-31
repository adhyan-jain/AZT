import type { GalleryState, SiteState } from "@/generated/prisma/client";

export const SITE_TRANSITIONS: Record<SiteState, readonly SiteState[]> = {
  DRAFT: ["LIVE", "ARCHIVED"],
  LIVE: ["ARCHIVED"],
  ARCHIVED: [],
};

export const GALLERY_TRANSITIONS: Record<GalleryState, readonly GalleryState[]> = {
  DRAFT: ["PUBLISHED", "HIDDEN"],
  PUBLISHED: ["HIDDEN"],
  HIDDEN: ["DRAFT", "PUBLISHED"],
};
