import type { Metadata } from "next";
import Link from "next/link";
import EditionCard from "@/components/EditionCard";
import { fetchEditions } from "@/lib/api";
import { Edition } from "@/types";

export const metadata: Metadata = {
  title: "Digital Paper Archive",
  description:
    "Browse all past Digital Paper issues from All Zone Times. The complete archive of the monthly Hindi newspaper.",
  openGraph: {
    title: "Digital Paper Archive — All Zone Times",
    description: "All past monthly Digital Paper issues — archive and story index",
  },
};

export default async function ArchivePage() {
  const res = await fetchEditions().catch(() => ({ data: [] as Edition[] }));
  const editions: Edition[] = res.data ?? [];

  // Group editions by year
  const editionsByYear: Record<string, Edition[]> = {};
  editions.forEach((edition: Edition) => {
    const year = new Date(edition.startDate).getFullYear().toString();
    if (!editionsByYear[year]) {
      editionsByYear[year] = [];
    }
    editionsByYear[year].push(edition);
  });

  const sortedYears = Object.keys(editionsByYear).sort(
    (a, b) => Number(b) - Number(a),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">
          Home
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">Archive</span>
      </nav>

      <h1 className="font-heading text-3xl font-bold text-charcoal border-b-2 border-newspaper-red pb-2 mb-8 inline-block">
        Digital Paper Archive
      </h1>

      <p className="text-muted mb-8 max-w-2xl">
        All monthly Digital Paper issues of All Zone Times are available here.
        Each edition compiles news from the 13th of one month through the
        12th of the next.
      </p>

      {sortedYears.map((year) => (
        <section key={year} className="mb-10" id={`archive-year-${year}`}>
          <h2 className="font-heading text-2xl font-bold text-charcoal mb-4 flex items-center gap-3">
            <span className="bg-newspaper-red text-white px-3 py-1 text-lg">
              {year}
            </span>
            <span className="flex-1 h-px bg-border" />
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {editionsByYear[year].map((edition) => (
              <EditionCard key={edition.id} edition={edition} />
            ))}
          </div>
        </section>
      ))}

      {sortedYears.length === 0 && (
        <p className="text-center text-muted py-12">
          No editions are available yet.
        </p>
      )}
    </div>
  );
}
