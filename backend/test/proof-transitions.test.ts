import { expect, it } from "vitest";
import { CANDIDATE_TRANSITIONS } from "@/lib/machines/import";
import { assertTransition } from "@/lib/machines/transition";
import type { CandidateState } from "@/generated/prisma/client";

const edges: Record<CandidateState, readonly CandidateState[]> = {
  NEEDS_REVIEW: ["VERIFIED", "EXCLUDED", "SPLIT", "MERGED", "SUPERSEDED"],
  VERIFIED: ["DRAFT_CREATED", "LINKED", "EXCLUDED", "SPLIT", "MERGED", "NEEDS_REVIEW"],
  EXCLUDED: ["NEEDS_REVIEW"],
  DRAFT_CREATED: [],
  LINKED: [],
  SPLIT: [],
  MERGED: [],
  SUPERSEDED: [],
};

const states = Object.keys(edges) as CandidateState[];
it.each(states.flatMap((from) => states.map((to) => [from, to] as const)))("%s → %s", (from, to) => {
  const move = () => assertTransition(CANDIDATE_TRANSITIONS, from, to);
  if (edges[from].includes(to)) expect(move).not.toThrow();
  else expect(move).toThrow(expect.objectContaining({ code: "ILLEGAL_TRANSITION" }));
});
