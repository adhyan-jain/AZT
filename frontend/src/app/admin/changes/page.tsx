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
  from: "पहले", to: "अब", role: "भूमिका", status: "स्थिति", state: "स्थिति", publication: "प्रकाशन", effect: "अनुमति",
  scopeType: "दायरा", scopeId: "दायरे का नंबर", assignmentId: "काम का नंबर", userId: "खाता", fromUserId: "पहले का खाता",
  toUserId: "नया खाता", revisionId: "प्रति", fromRevision: "पुरानी प्रति", sourceId: "मूल रिकॉर्ड", fileId: "फ़ाइल",
  editionFileId: "अंक की फ़ाइल", annotationId: "टिप्पणी", grantId: "अनुमति का नंबर", fields: "बदली हुई जानकारी",
  links: "जोड़", pages: "पन्ने", publishAt: "प्रकाशन का समय", expiresAt: "आखिरी समय", sessionsRevoked: "बंद किए गए लॉगिन",
  unverifiedEmailOverride: "बिना ईमेल जाँच के मंज़ूरी", publishNow: "तुरंत प्रकाशन", read: "पढ़ा गया", enabled: "चालू",
  count: "कुल", version: "प्रति", limit: "सीमा",
};
const values: Record<string, string> = {
  ACTIVE: "चालू", SUSPENDED: "रोक लगाई", DEACTIVATED: "बंद", ADMIN: "मालिक", VIEWER: "सदस्य",
  ALLOW: "मंज़ूर", DENY: "मना", GLOBAL: "सभी", EDITION: "अंक", REGION: "इलाका", COMMUNITY: "समाज", CATEGORY: "विषय", CHANNEL: "माध्यम",
  AUTHOR: "लेखक", EDITOR: "संपादक", REVIEWER: "जाँचकर्ता", DRAFT: "मसौदा", IN_REVIEW: "जाँच में", CHANGES_REQUESTED: "सुधार बाकी",
  APPROVED: "मंज़ूर", REJECTED: "अस्वीकार", SCHEDULED: "समय तय", RELEASED: "प्रकाशित", LIVE: "प्रकाशित",
  UNRELEASED: "अप्रकाशित", WITHDRAWN: "वापस लिया", QUEUED: "कतार में", RUNNING: "चल रहा है", SUCCEEDED: "पूरा",
  DEAD: "रुका", CANCELLED: "रद्द", PUBLISHED: "प्रकाशित", POSTPONED: "टला", COMPLETED: "पूरा", RECEIVED: "मिला",
  SCREENING: "छँटाई में", ASSIGNED: "सौंपा", VERIFYING: "जाँच में", CONVERTED: "खबर बनी", RESOLVED: "निपटा",
  NEEDS_DETAILS: "जानकारी बाकी", DUPLICATE: "दोहरा", SPAM: "अनचाहा", PENDING: "बाकी", ACCEPTED: "स्वीकार",
  WAITLISTED: "प्रतीक्षा सूची", DECLINED: "मना", ATTENDED: "उपस्थित", OPEN: "खुला", APPLIED: "लागू", DISMISSED: "हटाया",
  title: "शीर्षक", excerpt: "सार", content: "खबर का पाठ", author: "लेखक", featuredImage: "मुख्य तस्वीर", imageAlt: "तस्वीर का विवरण",
  imageCredit: "तस्वीर किसकी है", imageCaption: "तस्वीर की पंक्ति", regionIds: "इलाके", communityIds: "समाज", categoryIds: "विषय",
  tagIds: "टैग", isHighlighted: "खास खबर", editionId: "अंक", pdfPageNumber: "पन्ना", standalone: "अलग खबर",
  publicAnalytics: "पाठक आँकड़े", cmsNotifications: "सूचनाएँ",
};
function Difference({ diff }: { diff: Record<string, unknown> }) {
  const display = (value: unknown): string => {
    if (typeof value === "number") return String(value);
    if (typeof value === "boolean") return value ? "हाँ" : "नहीं";
    if (typeof value === "string") return values[value] ?? (/^\d{4}-\d{2}-\d{2}T/.test(value) ? timeText(value) : "—");
    if (Array.isArray(value)) return value.map(display).join(", ");
    return "—";
  };
  return <dl className="space-y-2">{Object.entries(diff).map(([key, value]) => <div key={key} className="border-b border-border pb-2">
    <dt className="font-bold">{diffKeys[key] ?? "बदलाव"}</dt>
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
    <p className="mb-3">{actorLabel(row)} ने {timeText(row.occurredAt)} पर: {actionLabel(row.action)}</p>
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
    <PageHeader title="Change History" text="किसने, कब और क्या बदला। लॉगिन और फ़ाइल के हिस्से खोजने पर ही दिखते हैं।"><CsvDownload key={filter} href={`${adminApi}/changes/export.csv?${filter}`} filename="azt-changes.csv" /></PageHeader>
    <form className="mb-3" onSubmit={search}>
      <Toolbar className="items-end">
        <Line name="q" label="बदलाव खोजें" type="search" maxLength={120} />
        <Button type="submit">खोजें</Button>
      </Toolbar>
      <details className="border-b border-border">
        <summary className="cursor-pointer py-2.5">और फ़िल्टर</summary>
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Line name="actor" label="खाता नंबर" type="number" min={1} error={errors.actor} />
          <Line name="action" label="काम का नाम" maxLength={120} />
          <Line name="object" label="रिकॉर्ड का नाम या नंबर" maxLength={120} />
          <Line name="from" label="इस तारीख से" type="date" error={errors.from} />
          <Line name="to" label="इस तारीख तक" type="date" error={errors.to} />
        </div>
      </details>
    </form>
    <State request={request}>{({ data, before }) => <>
      <DataTable caption="बदलाव की सूची" rows={data} rowKey={(row) => row.id} columns={[
        { label: "समय", cell: (row) => timeText(row.occurredAt) },
        { label: "किसने", cell: (row) => actorLabel(row) },
        { label: "क्या किया", cell: (row) => actionLabel(row.action) },
        { label: "किस पर", className: "lg:max-w-sm", cell: (row) => <Target row={row} /> },
        { label: "ब्योरा", plain: true, cell: (row) => <button type="button" className="min-h-11 underline" onClick={() => setSelected(row.id)}>ब्योरा देखें</button> },
      ]} empty={{ title: "कोई बदलाव नहीं मिला" }} />
      <Pager previous={pages.length ? () => setPages(pages.slice(0, -1)) : undefined} next={before ? () => setPages([...pages, before]) : undefined} />
    </>}</State>
    <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
      <DialogContent title="बदलाव का ब्यौरा">{selected && <AuditDetail id={selected} />}</DialogContent>
    </Dialog>
  </>;
}
