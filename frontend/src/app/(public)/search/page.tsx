import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import AnalyticsView from "@/components/azt/analytics-view";
import Link from "next/link";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { fetchCategories, fetchCommunities, fetchRegions, fetchSearch, fetchSubjects } from "@/lib/api";
import { resultHref } from "@/lib/search-highlight";
import { formatDate } from "@/lib/issues";
import { segments } from "@/lib/workflow";
import type { SearchResult } from "@/types/api";
import { kinds } from "./kinds";
import SearchForm, { type Option, type Query } from "./SearchForm";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

const keys = ["q", "type", "from", "to", "category", "community", "region", "place", "person", "organisation", "year", "month", "sort", "cursor"] as const;

async function options(load: () => Promise<{ data?: Option[] }>): Promise<Option[]> {
  try {
    return (await load()).data ?? [];
  } catch (err) {
    unstable_rethrow(err);
    return [];
  }
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const query: Query = {};
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) query[key] = value.trim();
  }
  const asked = Object.keys(query).some((k) => k !== "sort" && k !== "cursor");

  const subjects = (kind: string) => options(() => fetchSubjects(`kind=${kind}`));
  const [categories, communities, regions, people, organisations, places, topics, societies] = await Promise.all([
    options(fetchCategories), options(fetchCommunities), options(fetchRegions), subjects("PERSON"), subjects("ORGANISATION"),
    subjects("PLACE"), subjects("TOPIC"), subjects("COMMUNITY"),
  ]);
  const combine = (...groups: Option[][]) => [...new Map(groups.flat().map((item) => [item.slug, item])).values()];
  const placesList = combine(regions, [{ id: "janakpuri", name: "Janakpuri", slug: "janakpuri" }], places);
  let found: { data: SearchResult[]; nextCursor?: string | null; highlights?: string[] } | null = null;
  if (asked) {
    try {
      found = await fetchSearch(new URLSearchParams(query).toString());
    } catch (err) {
      unstable_rethrow(err);
    }
  }

  return (
    <div className="page-wrap public-page">
      <h1 className="font-heading text-headline-story md:text-headline-lead">Search</h1>
      <SearchForm key={new URLSearchParams(query).toString()} query={query} categories={combine(categories, topics)} communities={combine(communities, societies)}
        regions={placesList} people={people} organisations={organisations} />

      {!asked ? (
        <p className="text-muted">Search by name, community, neighbourhood or keyword.</p>
      ) : !found ? (
        <LoadError message="Search could not be completed right now." />
      ) : found.data.length === 0 ? (
        <EmptyState title="No results found" text="Try another word or remove filters.">
          {query.q && !query.cursor && <AnalyticsView term={query.q} />}
          <Link href="/search" className={buttonClass("secondary")}>
            Clear all
          </Link>
        </EmptyState>
      ) : (
        <>
          <ol aria-label="Results" className="public-search-results divide-y divide-border">
            {found.data.map((r, i) => (
              <li key={`${r.url}-${i}`} className="break-words py-3">
                <p className="text-meta text-muted">{[kinds[r.type], r.editionLabel, r.pageNumber && `Page ${r.pageNumber}`, r.date && formatDate(r.date)].filter(Boolean).join(" · ")}</p>
                <h2 className="font-heading text-headline-list">
                  <Link href={resultHref(r.url, found.highlights ?? [])} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    {r.title}
                  </Link>
                </h2>
                <p>
                  {segments(r.snippet, r.matches).map((part, n) => (part.hit ? <mark key={n}>{part.text}</mark> : part.text))}
                </p>
              </li>
            ))}
          </ol>
          {found.nextCursor && (
            <Link href={`/search?${new URLSearchParams({ ...query, cursor: found.nextCursor })}`} className={buttonClass("secondary", "mt-4")}>
              More results
            </Link>
          )}
        </>
      )}
    </div>
  );
}
