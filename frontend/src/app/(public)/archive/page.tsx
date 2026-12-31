import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb } from "@/components/azt/heading";
import IssueCover from "@/components/azt/issue-cover";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { filterArchive, issueDay, type ArchiveFilters } from "@/lib/archive";
import { loadEditions } from "@/lib/content";
import { currentIssue, formatDate } from "@/lib/issues";
import { issueLinks } from "@/lib/nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "पुराने समाचार पत्र", alternates: { canonical: "/archive" } };

const months = Array.from({ length: 12 }, (_, month) => formatDate(new Date(Date.UTC(2026, month, 15)).toISOString(), { month: "long" }));

export default async function ArchivePage({ searchParams }: { searchParams: Promise<ArchiveFilters> }) {
  const query = await searchParams;
  const filters: ArchiveFilters = Object.fromEntries(Object.entries(query).filter(([key, value]) =>
    ["year", "month", "from", "to", "type", "view"].includes(key) && typeof value === "string" && value));
  const editions = await loadEditions();
  const newest = editions && currentIssue(editions)?.edition.id;
  const years = [...new Set((editions ?? []).map((issue) => issueDay(issue.startDate).slice(0, 4)).filter(Boolean))].sort().reverse();
  const filtered = filterArchive(editions ?? [], filters);
  const list = filters.view === "list";
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to;

  return <div className="page-wrap space-y-4 py-4">
    <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "पुराने समाचार पत्र" }]} />
    <h1 className="font-heading text-headline-lead">पुराने समाचार पत्र</h1>
    <nav className="flex flex-wrap gap-2" aria-label="अंक देखने का तरीका">
      <Link className={buttonClass(list ? "secondary" : "primary")} aria-current={!list ? "page" : undefined}
        href={`/archive?${new URLSearchParams({ ...filters, view: "grid" })}`}>कवर</Link>
      <Link className={buttonClass(list ? "primary" : "secondary")} aria-current={list ? "page" : undefined}
        href={`/archive?${new URLSearchParams({ ...filters, view: "list" })}`}>सूची</Link>
    </nav>
    <form action="/archive" className="max-w-3xl">
      <input type="hidden" name="view" value={list ? "list" : "grid"} />
      <details open={["year", "month", "from", "to", "type"].some((key) => Object.hasOwn(filters, key))}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">और फ़िल्टर</summary>
        <div className="grid gap-3 py-2 sm:grid-cols-2 lg:grid-cols-3">
          <label>साल<select name="year" className={controlClass} defaultValue={filters.year}>
            <option value="">सभी साल</option>{years.map((year) => <option key={year}>{year}</option>)}
          </select></label>
          <label>महीना<select name="month" className={controlClass} defaultValue={filters.month}>
            <option value="">सभी महीने</option>{months.map((month, i) => <option key={month} value={String(i + 1).padStart(2, "0")}>{month}</option>)}
          </select></label>
          <label>अंक का प्रकार<select name="type" className={controlClass} defaultValue={filters.type}>
            <option value="">सभी अंक</option><option value="regular">मासिक अंक</option><option value="special">विशेष अंक</option>
          </select></label>
          <label>कब से<input className={controlClass} type="date" name="from" defaultValue={filters.from} /></label>
          <label>कब तक<input className={controlClass} type="date" name="to" defaultValue={filters.to} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? "archive-range-error" : undefined} /></label>
          <button className={buttonClass("primary", "self-end")} type="submit">अंक दिखाएँ</button>
        </div>
        {invalidRange && <p id="archive-range-error" role="alert" className="text-newspaper-red">आखिरी तारीख पहली तारीख के बाद रखें।</p>}
      </details>
    </form>
    {!editions ? <LoadError message="अंकों की सूची नहीं खुली।" /> : invalidRange ? null : !filtered.length ? (
      <EmptyState title="कोई अंक नहीं मिला">
        <Link href={editions.length ? "/archive" : issueLinks.current.href} className={buttonClass("secondary")}>
          {editions.length ? "सभी अंक देखें" : issueLinks.current.label}
        </Link>
      </EmptyState>
    ) : <ul className={list ? "divide-y divide-border" : "grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5"}>
      {filtered.map((edition) => <li key={edition.id} className={list ? "py-2" : undefined}>
        {list ? <Link className={buttonClass("link")} href={`/digital-paper/${encodeURIComponent(edition.slug)}`}>
          {edition.title}{edition.startDate ? ` · ${formatDate(edition.startDate)}` : ""}
        </Link> : <IssueCover edition={edition} badge={edition.id === newest ? "नवीनतम" : undefined} caption />}
      </li>)}
    </ul>}
  </div>;
}
