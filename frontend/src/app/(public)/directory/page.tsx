import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Listings from "./Listings";
import Highlight from "@/components/azt/highlight";
import { readHighlights } from "@/lib/search-highlight";
import { Breadcrumb } from "@/components/azt/heading";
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
export const metadata: Metadata = {
  title: "निर्देशिका",
  description: "ऑल जोन टाइम्स की प्रकाशित निर्देशिकाएँ।",
  alternates: { canonical: "/directory" },
};

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string; highlight?: string }> }) {
  const query = await searchParams;
  const listings = query.tab === "listings";
  const terms = readHighlights(query.highlight);
  const releases: DirectoryRelease[] | null = listings ? [] : await fetchDirectoryReleases().then(
    (r) => r.data ?? [],
    () => null,
  );

  return (
    <div className="page-wrap py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "निर्देशिका" }]} />
      <h1 className="mb-4 font-heading text-headline-lead">निर्देशिका</h1>
      <Link className={buttonClass("secondary", "mb-4")} href="/contact?kind=listing">निर्देशिका में बदलाव भेजें</Link>
      <nav aria-label="निर्देशिका" className="mb-3 flex flex-wrap gap-2">
        <Link aria-current={!listings ? "page" : undefined} href="/directory" className={buttonClass(listings ? "secondary" : "primary")}>छपी निर्देशिकाएँ</Link>
        <Link aria-current={listings ? "page" : undefined} href="/directory?tab=listings" className={buttonClass(listings ? "primary" : "secondary")}>नामों की सूची</Link>
      </nav>
      {listings ? <Suspense fallback={<LoadingState />}><Listings q={typeof query.q === "string" ? query.q.slice(0, 150) : ""} page={Math.min(1000, Math.max(1, Number.parseInt(query.page ?? "", 10) || 1))} /></Suspense> : !releases ? (
        <LoadError message="निर्देशिका लोड नहीं हो सकी।" />
      ) : releases.length === 0 ? (
        <EmptyState title="अभी कोई निर्देशिका प्रकाशित नहीं हुई है">
          <Link href="/" className={buttonClass()}>
            मुखपृष्ठ पर जाएँ
          </Link>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border-dark border-t-2 border-charcoal">
          {releases.map((r) => (
            <li id={`release-${r.id}`} key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <h2 className="font-heading text-headline-story"><Highlight text={r.title} terms={terms} /></h2>
                {r.releaseDate && <p className="text-meta text-muted">{formatDate(r.releaseDate)}</p>}
                {r.description && <p className="text-charcoal-light"><Highlight text={r.description} terms={terms} /></p>}
              </div>
              <a href={getPdfUrl(r.pdfUrl)} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
                निर्देशिका खोलें
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
