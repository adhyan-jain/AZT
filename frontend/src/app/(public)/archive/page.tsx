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
import { loadPublicationBrand } from "@/lib/site-api";
import { issueLinks } from "@/lib/nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Old Issues", alternates: { canonical: "/archive" } };

const months = Array.from({ length: 12 }, (_, month) => formatDate(new Date(Date.UTC(2026, month, 15)).toISOString(), { month: "long" }));

export default async function ArchivePage({ searchParams }: { searchParams: Promise<ArchiveFilters> }) {
  const query = await searchParams;
  const filters: ArchiveFilters = Object.fromEntries(Object.entries(query).filter(([key, value]) =>
    ["year", "month", "from", "to", "type", "view"].includes(key) && typeof value === "string" && value));
  const [editions, { name }] = await Promise.all([loadEditions(), loadPublicationBrand()]);
  const newest = editions && currentIssue(editions)?.edition.id;
  const years = [...new Set((editions ?? []).map((issue) => issueDay(issue.startDate).slice(0, 4)).filter(Boolean))].sort().reverse();
  const filtered = filterArchive(editions ?? [], filters);
  const list = filters.view === "list";
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to;

  return <div className="page-wrap public-page space-y-4">
    <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Old Issues" }]} />
    <h1 className="font-heading text-headline-lead">Old Issues</h1>
    <nav className="public-pills" aria-label="View issues as">
      <Link className={buttonClass(list ? "secondary" : "primary")} aria-current={!list ? "page" : undefined}
        href={`/archive?${new URLSearchParams({ ...filters, view: "grid" })}`}>Covers</Link>
      <Link className={buttonClass(list ? "primary" : "secondary")} aria-current={list ? "page" : undefined}
        href={`/archive?${new URLSearchParams({ ...filters, view: "list" })}`}>List</Link>
    </nav>
    <form action="/archive" className="public-filter max-w-3xl">
      <input type="hidden" name="view" value={list ? "list" : "grid"} />
      <details open={["year", "month", "from", "to", "type"].some((key) => Object.hasOwn(filters, key))}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">More filters</summary>
        <div className="grid gap-3 py-2 sm:grid-cols-2 lg:grid-cols-3">
          <label>Year<select name="year" className={controlClass} defaultValue={filters.year}>
            <option value="">All years</option>{years.map((year) => <option key={year}>{year}</option>)}
          </select></label>
          <label>Month<select name="month" className={controlClass} defaultValue={filters.month}>
            <option value="">All months</option>{months.map((month, i) => <option key={month} value={String(i + 1).padStart(2, "0")}>{month}</option>)}
          </select></label>
          <label>Issue type<select name="type" className={controlClass} defaultValue={filters.type}>
            <option value="">All issues</option><option value="regular">Monthly issue</option><option value="special">Special issue</option>
          </select></label>
          <label>From<input className={controlClass} type="date" name="from" defaultValue={filters.from} /></label>
          <label>To<input className={controlClass} type="date" name="to" defaultValue={filters.to} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? "archive-range-error" : undefined} /></label>
          <button className={buttonClass("primary", "self-end")} type="submit">Show issues</button>
        </div>
        {invalidRange && <p id="archive-range-error" role="alert" className="text-newspaper-red">Choose an end date after the start date.</p>}
      </details>
    </form>
    {!editions ? <LoadError message="Could not load the list of issues." /> : invalidRange ? null : !filtered.length ? (
      <EmptyState title="No issues found">
        <Link href={editions.length ? "/archive" : issueLinks.current.href} className={buttonClass("secondary")}>
          {editions.length ? "View all issues" : issueLinks.current.label}
        </Link>
      </EmptyState>
    ) : <ul className={list ? "divide-y divide-border" : "public-issue-grid"}>
      {filtered.map((edition) => <li key={edition.id} className={list ? "py-2" : undefined}>
        {list ? <Link className={buttonClass("link")} href={`/digital-paper/${encodeURIComponent(edition.slug)}`}>
          {edition.title}{edition.startDate ? ` · ${formatDate(edition.startDate)}` : ""}
        </Link> : <IssueCover edition={edition} name={name} badge={edition.id === newest ? "Latest" : undefined} caption />}
      </li>)}
    </ul>}
  </div>;
}
