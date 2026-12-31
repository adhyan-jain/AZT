import type { EditionFileState, EditionPublication } from "@/generated/prisma/client";

export const FILE_TRANSITIONS: Record<EditionFileState, readonly EditionFileState[]> = {
  UPLOADING: ["CHECKING", "CANCELLED", "INTERRUPTED", "REJECTED"],
  CHECKING: ["READY", "REJECTED", "CHECKING", "NEEDS_EXPORT", "ARCHIVED"],
  REJECTED: ["CHECKING"],
  READY: ["REPLACED"],
  REPLACED: [],
  CANCELLED: [],
  NEEDS_EXPORT: ["ARCHIVED"],
  ARCHIVED: [],
  INTERRUPTED: ["UPLOADING", "CANCELLED"],
};

// LIVE -> LIVE is a release of a corrected file or cover; the command also
// requires that something actually changed.
export const PUBLICATION_TRANSITIONS: Record<EditionPublication, readonly EditionPublication[]> = {
  UNRELEASED: ["LIVE"],
  LIVE: ["WITHDRAWN", "LIVE"],
  WITHDRAWN: ["LIVE"],
};
