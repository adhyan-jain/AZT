import type { CandidateState, ImportRunState } from "@/generated/prisma/client";

export const RUN_TRANSITIONS: Record<ImportRunState, readonly ImportRunState[]> = {
  QUEUED: ["RUNNING", "CANCELLED"],
  RUNNING: ["REVIEW_READY", "PARTIAL", "CANCELLED", "FAILED"],
  REVIEW_READY: ["COMPLETED"],
  PARTIAL: ["RUNNING", "REVIEW_READY", "CANCELLED"],
  FAILED: ["QUEUED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const CANDIDATE_TRANSITIONS: Record<CandidateState, readonly CandidateState[]> = {
  NEEDS_REVIEW: ["VERIFIED", "EXCLUDED", "SPLIT", "MERGED"],
  VERIFIED: ["DRAFT_CREATED", "LINKED", "EXCLUDED", "SPLIT", "MERGED", "NEEDS_REVIEW"],
  EXCLUDED: ["NEEDS_REVIEW"],
  DRAFT_CREATED: [],
  LINKED: [],
  SPLIT: [],
  MERGED: [],
};
