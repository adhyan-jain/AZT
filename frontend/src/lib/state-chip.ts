import type { Status } from "@/components/ui/chip";
import type { RevisionState } from "@/types/api";

const chips: Record<RevisionState, [Status, string?]> = {
  DRAFT: ["draft"],
  IN_REVIEW: ["review"],
  CHANGES_REQUESTED: ["returned"],
  APPROVED: ["approved"],
  REJECTED: ["returned", "Rejected"],
  SCHEDULED: ["scheduled"],
  RELEASED: ["published"],
  SUPERSEDED: ["draft", "Old copy"],
};

export const stateChip = (state?: RevisionState) => chips[state ?? "DRAFT"] ?? chips.DRAFT;
