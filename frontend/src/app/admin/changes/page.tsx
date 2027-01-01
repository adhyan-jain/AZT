"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DataTable, PageHeader, Toolbar } from "@/components/admin/page-parts";
import { actionLabel, actorLabel, adminApi, CsvDownload, Pager, resourceLabel, resourceLink, State, timeText, type AuditRow } from "@/components/admin/operations-ui";
import { fieldErrors, Line, useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const diffKeys: Record<string, string> = {
  from: "Before", to: "After", role: "Role", status: "Status", state: "Status", publication: "Publication", effect: "Permission",
  scopeType: "Scope", scopeId: "Scope ID", assignmentId: "Assignment ID", userId: "Account", fromUserId: "Previous account",
  toUserId: "New account", revisionId: "Revision", fromRevision: "Previous revision", sourceId: "Source record", fileId: "File",
  editionFileId: "Issue file", annotationId: "Comment", grantId: "Permission ID", fields: "Changed fields",
  links: "Links", pages: "Pages", publishAt: "Publication time", expiresAt: "Expires at", sessionsRevoked: "Ended sessions",
  unverifiedEmailOverride: "Unverified email override", publishNow: "Publish now", read: "Read", enabled: "Active",
  count: "Total", version: "Revision", limit: "Limit",
};
const values: Record<string, string> = {
  ACTIVE: "Active", SUSPENDED: "Suspended", DEACTIVATED: "Inactive", ADMIN: "Owner", VIEWER: "Member",
  ALLOW: "Approved", DENY: "Deny", GLOBAL: "All", EDITION: "Issue", REGION: "Region", COMMUNITY: "Community", CATEGORY: "Category", CHANNEL: "Channel",
  AUTHOR: "Author", EDITOR: "Editor", REVIEWER: "Reviewer", DRAFT: "Draft", IN_REVIEW: "In review", CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved", REJECTED: "Rejected", SCHEDULED: "Scheduled", RELEASED: "Published", LIVE: "Published",
  UNRELEASED: "Unpublished", WITHDRAWN: "Withdrawn", QUEUED: "Queued", RUNNING: "Running", SUCCEEDED: "Complete",
  DEAD: "Stopped", CANCELLED: "Cancelled", PUBLISHED: "Published", POSTPONED: "Postponed", COMPLETED: "Complete", RECEIVED: "Received",
  SCREENING: "Screening", ASSIGNED: "Assigned", VERIFYING: "In review", CONVERTED: "Converted to story", RESOLVED: "Resolved",
  NEEDS_DETAILS: "Needs details", DUPLICATE: "Duplicate", SPAM: "Spam", PENDING: "Pending", ACCEPTED: "Accepted",
  WAITLISTED: "Waitlisted", DECLINED: "Declined", ATTENDED: "Attended", OPEN: "Open", APPLIED: "Applied", DISMISSED: "Dismissed",
  title: "Title", excerpt: "Summary", content: "Story text", author: "Author", featuredImage: "Main photo", imageAlt: "Image description",
  imageCredit: "Photo credit", imageCaption: "Photo caption", regionIds: "Regions", communityIds: "Community", categoryIds: "Category",
  tagIds: "Tags", isHighlighted: "Featured story", editionId: "Issue", pdfPageNumber: "Page", standalone: "Standalone story",
  publicAnalytics: "Reader statistics", cmsNotifications: "Notifications",
};
function Difference({ diff }: { diff: Record<string, unknown> }) {
  const display = (value: unknown): string => {
    if (typeof value === "number") return String(value);
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "string") return values[value] ?? (/^\d{4}-\d{2}-\d{2}T/.test(value) ? timeText(value) : "—");
    if (Array.isArray(value)) return value.map(display).join(", ");
    return "—";
  };
  return <dl className="space-y-2">{Object.entries(diff).map(([key, value]) => <div key={key} className="border-b border-border pb-2">
    <dt className="font-bold">{diffKeys[key] ?? "Changes"}</dt>
    <dd>{value && typeof value === "object" && !Array.isArray(value)
      ? <Difference diff={value as Record<string, unknown>} /> : display(value)}</dd>
  </div>)}</dl>;
}

function Target({ row }: { row: AuditRow }) {
  const href = row.resourceId && row.action !== "article.purge" ? resourceLink(row.resourceType, row.resourceId) : null;
  const text = row.title ? `${resourceLabel(row.resourceType)}: ${row.title}` : resourceLabel(row.resourceType);
  return href ? <Link href={href} className="wrap-anywhere underline">{text}</Link> : text;
}

function AuditDetail({ id }: { id: number }) {
  const request = useDesk<AuditRow>(`${adminApi}/changes/${id}`);
  return <State request={request}>{(row) => <>
    <p className="font-bold"><Target row={row} /></p>
    <p className="mb-3">{actorLabel(row)} · {timeText(row.occurredAt)} · {actionLabel(row.action)}</p>
    {row.diff && Object.keys(row.diff).length ? <Difference diff={row.diff} />
      : <p className="text-muted">इस बदलाव में और कोई ब्योरा नहीं है।</p>}
  </>}</State>;
}

export default function Changes() {
  const params = useSearchParams();
  const [selected, setSelected] = useState(() => Number(params.get("record")) || null);
  const [filter, setFilter] = useState("");
  const [pages, setPages] = useState<number[]>([]);
  const query = new URLSearchParams(filter);
  if (pages.length) query.set("before", String(pages.at(-1)));
  const request = useDesk<{ data: AuditRow[]; before: number | null }>(`${adminApi}/changes?${query}`, true);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setFilter(new URLSearchParams([...values].filter(([, value]) => value).map(([key, value]) => [key, String(value)])).toString());
    setPages([]);
  }
  const errors = fieldErrors(request.error);
  return <>
    <PageHeader title="Change history" text="किसने, कब और क्या बदला। लॉगिन और फ़ाइल के हिस्से खोजने पर ही दिखते हैं।"><CsvDownload key={filter} href={`${adminApi}/changes/export.csv?${filter}`} filename="azt-changes.csv" /></PageHeader>
    <form className="mb-3" onSubmit={search}>
      <Toolbar className="items-end">
        <Line name="q" label="Search changes" type="search" maxLength={120} />
        <Button type="submit">Search</Button>
      </Toolbar>
      <details className="border-b border-border">
        <summary className="cursor-pointer py-2.5">More filters</summary>
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Line name="actor" label="Account ID" type="number" min={1} error={errors.actor} />
          <Line name="action" label="Action name" maxLength={120} />
          <Line name="object" label="Record name or ID" maxLength={120} />
          <Line name="from" label="From date" type="date" error={errors.from} />
          <Line name="to" label="To date" type="date" error={errors.to} />
        </div>
      </details>
    </form>
    <State request={request}>{({ data, before }) => <>
      <DataTable caption="Change history" rows={data} rowKey={(row) => row.id} columns={[
        { label: "Time", cell: (row) => timeText(row.occurredAt) },
        { label: "Changed by", cell: (row) => actorLabel(row) },
        { label: "Action", cell: (row) => actionLabel(row.action) },
        { label: "Item", className: "lg:max-w-sm", cell: (row) => <Target row={row} /> },
        { label: "Details", plain: true, cell: (row) => <button type="button" className="min-h-11 underline" onClick={() => setSelected(row.id)}>View details</button> },
      ]} empty={{ title: "No matching changes" }} />
      <Pager previous={pages.length ? () => setPages(pages.slice(0, -1)) : undefined} next={before ? () => setPages([...pages, before]) : undefined} />
    </>}</State>
    <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
      <DialogContent title="Change details">{selected && <AuditDetail id={selected} />}</DialogContent>
    </Dialog>
  </>;
}
