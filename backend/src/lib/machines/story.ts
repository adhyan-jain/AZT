import type { ArticlePublication, RevisionState } from "@/generated/prisma/client";

export const REVISION_TRANSITIONS: Record<RevisionState, readonly RevisionState[]> = {
  DRAFT: ["IN_REVIEW", "SUPERSEDED"],
  IN_REVIEW: ["CHANGES_REQUESTED", "APPROVED", "REJECTED", "SUPERSEDED"],
  CHANGES_REQUESTED: ["DRAFT", "SUPERSEDED"],
  APPROVED: ["SCHEDULED", "RELEASED", "SUPERSEDED"],
  REJECTED: [],
  SCHEDULED: ["APPROVED", "RELEASED", "SUPERSEDED"],
  RELEASED: ["SUPERSEDED"],
  SUPERSEDED: [],
};

// LIVE -> LIVE is the release of a correction.
export const ARTICLE_TRANSITIONS: Record<ArticlePublication, readonly ArticlePublication[]> = {
  UNRELEASED: ["LIVE"],
  LIVE: ["WITHDRAWN", "LIVE"],
  WITHDRAWN: ["LIVE"],
};
