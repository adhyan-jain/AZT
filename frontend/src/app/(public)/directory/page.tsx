import { publicMetadata } from "@/lib/public-metadata";
import { loadPublicationBrand } from "@/lib/site-api";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Listings from "./Listings";
import Highlight from "@/components/azt/highlight";
import { readHighlights } from "@/lib/search-highlight";
import { AboutTabs } from "@/components/azt/public-sections";
import { EmptyState, LoadingState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { fetchDirectoryReleases, getPdfUrl } from "@/lib/api";
import { formatDate } from "@/lib/issues";

interface DirectoryRelease {
  id: number;
  title: string;
  description: string | null;
  releaseDate: string | null;
  pdfUrl: string;
}

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await loadPublicationBrand();
  return publicMetadata("/directory", "Directory", `Published directories from ${name}.`);
}

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string; highlight?: string }> }) {
  const query = await searchParams;
  const listings = query.tab === "listings";
  const terms = readHighlights(query.highlight);
  const releases: DirectoryRelease[] | null = listings ? [] : await fetchDirectoryReleases().then(
    (r) => r.data ?? [],
    () => null,
  );

  return (
    <div className="page-wrap public-page">
      <h1>Directory</h1>
      <AboutTabs active="/directory" />
      <Link className={buttonClass("secondary", "mb-4")} href="/contact?kind=listing">Suggest a directory update</Link>
      <nav aria-label="Directory" className="public-pills">
        <Link aria-current={!listings ? "page" : undefined} href="/directory" className={buttonClass(listings ? "secondary" : "primary")}>Printed Directories</Link>
        <Link aria-current={listings ? "page" : undefined} href="/directory?tab=listings" className={buttonClass(listings ? "primary" : "secondary")}>Directory Listings</Link>
      </nav>
      {listings ? <Suspense fallback={<LoadingState />}><Listings q={typeof query.q === "string" ? query.q.slice(0, 150) : ""} page={Math.min(1000, Math.max(1, Number.parseInt(query.page ?? "", 10) || 1))} /></Suspense> : !releases ? (
        <LoadError message="Could not load directories." />
      ) : releases.length === 0 ? (
        <EmptyState title="No directories published yet">
          <Link href="/" className={buttonClass()}>
            Go to Home
          </Link>
        </EmptyState>
      ) : (
        <ul className="max-w-4xl divide-y divide-border border-t border-border">
          {releases.map((r) => (
            <li id={`release-${r.id}`} key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <h2 className="font-heading text-headline-story"><Highlight text={r.title} terms={terms} /></h2>
                {r.releaseDate && <p className="text-meta text-muted">{formatDate(r.releaseDate)}</p>}
                {r.description && <p className="text-charcoal-light"><Highlight text={r.description} terms={terms} /></p>}
              </div>
              <a href={getPdfUrl(r.pdfUrl)} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
                Open directory
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
