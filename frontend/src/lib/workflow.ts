import type { AllowedActions, Publication, RevisionState, SearchResult } from "@/types/api";

export const allows = (list: AllowedActions | undefined, action: string) =>
  !!list?.some((a) => (typeof a === "string" ? a === action : a.action === action && a.allowed));

export type StoryAction = "submit" | "request-changes" | "reject" | "approve" | "schedule" | "unschedule" | "release" | "publish-now" | "withdraw";

/** Buttons to show: the state machine in docs/api-contract.md, narrowed by the actor's permissions. */
export function storyActions(state: RevisionState, publication: Publication, allowed: AllowedActions | undefined): StoryAction[] {
  const can = (a: string) => allows(allowed, a);
  const editable = state === "DRAFT" || state === "CHANGES_REQUESTED";
  const publish = can("publication.publish") && (publication !== "LIVE" || can("publication.correct"));
  const found: [StoryAction, boolean][] = [
    ["publish-now", state === "DRAFT" && can("approval.grant") && publish],
    ["submit", editable && (can("draft.submit") || can("approval.request"))],
    ["approve", state === "IN_REVIEW" && can("approval.grant")],
    ["request-changes", state === "IN_REVIEW" && can("approval.grant")],
    ["reject", state === "IN_REVIEW" && can("approval.grant")],
    ["release", (state === "APPROVED" || state === "SCHEDULED") && publish],
    ["schedule", state === "APPROVED" && can("publication.schedule")],
    ["unschedule", state === "SCHEDULED" && can("publication.schedule")],
    ["withdraw", publication === "LIVE" && can("publication.withdraw")],
  ];
  return found.filter(([, show]) => show).map(([action]) => action);
}

/** Splits plain text at match ranges, so a snippet is never treated as HTML. */
export function segments(text: string, matches: SearchResult["matches"] = []) {
  const ranges = matches
    .map((m) => (Array.isArray(m) ? m : ([m.start, m.end] as const)))
    .map(([a, b]) => [Math.max(0, a), Math.min(text.length, b)] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const out: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    if (from > at) out.push({ text: text.slice(at, from), hit: false });
    out.push({ text: text.slice(from, end), hit: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
