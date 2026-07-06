import type { Metadata } from "next";
import Link from "next/link";
import EditionCard from "@/components/EditionCard";
import { mockEditions } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Digital Paper Archive",
  description:
    "ऑल ज़ोन टाइम्स के सभी पुराने Digital Paper देखें। मासिक हिंदी अखबार का पूरा संग्रह।",
  openGraph: {
    title: "Digital Paper Archive — ऑल ज़ोन टाइम्स",
    description: "सभी पुराने मासिक Digital Paper — archive and story index",
  },
};

export default function ArchivePage() {
  // Group editions by year
  const editionsByYear: Record<string, typeof mockEditions> = {};
  mockEditions.forEach((edition) => {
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
        ऑल ज़ोन टाइम्स के सभी मासिक Digital Paper यहाँ उपलब्ध हैं। प्रत्येक संस्करण 13
        तारीख से अगले महीने की 12 तारीख तक का समाचार संकलन है।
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
          अभी कोई संस्करण उपलब्ध नहीं है।
        </p>
      )}
    </div>
  );
}
