import Link from "next/link";
import { Metadata } from "next";
import EditionCard from "@/components/EditionCard";
import { fetchEditions } from "@/lib/api";
import { Edition } from "@/types";

export const metadata: Metadata = {
  title: "Digital Paper",
  description: "Browse all published editions of All Zone Times",
};

export default async function NewspapersPage() {
  const res = await fetchEditions().catch(() => ({ data: [] as Edition[] }));
  const allEditions = [...(res.data ?? [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <nav className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">
          ← Home
        </Link>
      </nav>
      {/* Page Header */}
      <section className="mb-8">
        <h1 className="text-4xl font-bold text-newspaper-red mb-2">Digital Paper</h1>
        <p className="text-muted">
          All published Digital Paper editions of All Zone Times are
          available here.
        </p>
      </section>

      <hr className="newspaper-divider" />

      {/* Editions Grid */}
      <section className="py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {allEditions.map((edition) => (
            <EditionCard key={edition.id} edition={edition} variant="large" />
          ))}
        </div>

        {allEditions.length === 0 && (
          <div className="text-center py-12">
            <p className="text-muted text-lg">No Digital Paper is available.</p>
          </div>
        )}
      </section>

      <hr className="newspaper-divider" />

      {/* CTA Section */}
      <section className="py-8 text-center">
        <p className="text-muted mb-4">
          Subscribe to our newspaper for new Digital Paper issues.
        </p>
        <Link
          href="/about"
          className="inline-block px-6 py-2.5 bg-newspaper-red text-white font-medium rounded hover:bg-red-700 transition-colors"
        >
          Learn More
        </Link>
      </section>
    </div>
  );
}
