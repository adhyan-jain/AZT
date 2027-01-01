"use client";

import { useState, type ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { errorMessage, errorStatus, toError } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";

export const adminApi = "/api/admin";
export const dateText = (date: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(date));
export const timeText = (date: string) => formatDateTime(date);
export const numberText = (n: number) => new Intl.NumberFormat("en-IN").format(n);

export function State<T>({ request, children }: {
  request: { data?: T; error?: unknown; reload: () => void }; children: (data: T) => ReactNode;
}) {
  if (errorStatus(request.error) === 403) return <NoAccess />;
  if (errorStatus(request.error) === 404) return <EmptyState title="Record unavailable" />;
  if (request.error) return <ErrorState message={errorMessage(request.error, "जानकारी नहीं खुली।")} onRetry={request.reload} />;
  if (request.data === undefined) return <LoadingState />;
  return children(request.data);
}

export function Panel({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return <section className="min-w-0 space-y-3 rounded-control border border-border bg-paper p-4">
    <h2 className="flex items-center gap-2 font-heading text-headline-list">{title}
      {!!count && <span className="rounded-control bg-newspaper-red px-2 font-body text-meta font-bold text-white">{numberText(count)}</span>}
    </h2>
    {children}
  </section>;
}

export function Choices<T extends string>({ options, selected, onChange }: {
  options: readonly { value: T; label: string }[]; selected: T; onChange: (key: T) => void;
}) {
  return <div role="group" aria-label="Choose list" className="mb-4 flex flex-wrap gap-2">
    {options.map(({ value, label }) => <Button key={value} aria-pressed={selected === value} variant={selected === value ? "primary" : "secondary"}
      onClick={() => onChange(value)}>{label}</Button>)}
  </div>;
}

export function Pager({ previous, next }: { previous?: () => void; next?: () => void }) {
  if (!previous && !next) return null;
  return <nav aria-label="List pages" className="mt-3 flex flex-wrap gap-2">
    <Button variant="secondary" disabled={!previous} onClick={previous}>Previous page</Button>
    <Button variant="secondary" disabled={!next} onClick={next}>Next page</Button>
  </nav>;
}

const resources: Record<string, string> = {
  Article: "Story", Edition: "Issue", EditionFile: "Issue file", Event: "Event", EventEntry: "Registration",
  User: "Account", Session: "Session", Invitation: "Invitation", Media: "Photo or file", Submission: "Reader messages", Job: "System job",
  SiteRevision: "Website revision", AuditEvent: "Change history", AnalyticsDaily: "Reader statistics", OperationsSettings: "Settings",
  ImportRun: "Issue pages", Candidate: "Printed story", SiteLinkCheck: "Link check", StoryFilter: "Saved story list",
  tags: "Tags", collections: "Category", galleries: "Gallery", videos: "Video", timeline: "Achievement", team: "Team",
};
export const resourceLabel = (kind: string) => resources[kind] ?? "Website";
export function resourceLink(kind: string, id: number | string) {
  if (kind === "Article") return `/admin/articles/${id}`;
  if (kind === "Submission") return `/admin/inbox/${id}`;
  if (kind === "Edition") return `/admin/editions/${id}`;
  if (kind === "Event") return `/admin/events/${id}`;
  if (kind === "Job") return "/admin/operations?state=DEAD";
  if (kind === "SiteRevision") return "/admin/site";
  return null;
}

const actions: Record<string, string> = {
  "editionFile.part": "Uploaded file part", "auth.login": "Signed in", "auth.reauth": "Verified identity again",
  "auth.invitation.accept": "Accepted invitation", "auth.session.revoke": "Ended session", "import.run.create": "Started reading pages",
  "import.drafts": "Created drafts", "article.pages": "Linked printed pages", "event.asset.upload": "Added file", "event.open": "Opened registration",
  "event.close": "Closed registration", "event.photo.add": "Added photo", "event.photo.remove": "Removed photo", "event.photo.update": "Updated photo",
  "event.approve-results": "Approved results", "event.approve-gallery": "Approved gallery", "event.complete": "Marked complete",
  "event.postpone": "Postponed", "event.reschedule": "Rescheduled", "event.entry.result": "Saved result", "event.entry.attend": "Marked attendance",
  "event.entry.self-withdraw": "Withdrew registration", "event.entry.withdraw": "Withdrew registration", "site.activate": "Published website changes",
  "submission.staff.transition": "Changed message status", "submission.staff.convert": "Created story",
  "submission.staff.request-details": "Requested details", "submission.staff.reopen": "Reopened", "submission.staff.note": "Added note",
  "site.links.queue": "Started link check", "site.links.complete": "Finished link check", "user.status.set": "Changed account status",
  "user.role.set": "Changed role", "user.grant.add": "Granted permission", "user.grant.revoke": "Removed permission", "user.invitation.create": "Created invitation",
  "user.invitation.revoke": "Cancelled invitation", "operations.settings": "Changed settings",
};
const verbs: Record<string, string> = {
  create: "Created", update: "Edited", save: "Saved", edit: "Edited", assign: "Assigned", unassign: "Removed assignment", transfer: "Transferred work",
  approve: "Approved", release: "Published", republish: "Republished", publish: "Published", publishNow: "Published",
  archive: "Archived", restore: "Restored", rollback: "Restored previous revision", delete: "Removed", retry: "Retried", cancel: "Cancelled",
  dead: "Job stopped", export: "Downloaded list", withdraw: "Withdrew", requestChanges: "Requested changes", reject: "Rejected",
  submit: "Sent for review", schedule: "Scheduled", unschedule: "Cancelled schedule", blocked: "Blocked", upload: "Uploaded",
  receive: "Received", register: "Registered", accept: "Accepted", decline: "Declined", purge: "Deleted permanently", redact: "Deleted private details",
  duplicate: "Marked duplicate", revoke: "Revoked", replace: "Replaced file", complete: "Completed upload", verify: "Verified",
  retention: "Deleted old statistics", queue: "Queued", prune: "Cleaned up",
};
export const actionLabel = (action: string) => actions[action] ?? verbs[action.split(".").at(-1) ?? ""] ?? "Changed";
export type AuditRow = {
  id: number; actorId: number | null; actorName: string | null; occurredAt: string; action: string; resourceType: string;
  resourceId: string | null; title: string | null; diff: Record<string, unknown> | null;
};
export const actorLabel = ({ actorId, actorName }: AuditRow) => actorName || (actorId ? "Unnamed account" : "Automatic");

export function CsvDownload({ href, filename }: { href: string; filename: string }) {
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: string }>({});
  async function download() {
    setState({ busy: true });
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) throw toError(response.status, await response.json());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ done: true });
    } catch (error) {
      setState({ error: errorMessage(error, "फ़ाइल डाउनलोड नहीं हुई।") });
    }
  }
  return <div className="space-y-2">
    <Button variant="secondary" busy={state.busy} onClick={() => void download()}>Download list</Button>
    {state.error && <Notice tone="error">{state.error}</Notice>}
    {state.done && <p role="status">फ़ाइल डाउनलोड के लिए तैयार है।</p>}
  </div>;
}
