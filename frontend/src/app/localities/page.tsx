import { Metadata } from "next";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockRegions } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Localities",
  description: "Locality-wise coverage for Delhi NCR",
};

export default function LocalitiesPage() {
  const articles = mockArticles.filter(
    (article) => article.regions && article.regions.length > 0,
  );

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <section>
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          Localities
        </h1>
        <p className="text-muted text-sm sm:text-base">
          Locality-wise coverage for Delhi NCR: Janakpuri, Rohini, Dwarka,
          Noida, Ghaziabad, Gurugram and surrounding belts.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {mockRegions.map((region) => (
          <span
            key={region.id}
            className="rounded-full bg-charcoal px-3 py-1 text-sm font-medium text-white"
          >
            {region.name}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>

      <div className="text-sm text-muted">
        <Link
          href="/articles"
          className="text-newspaper-red font-semibold hover:underline"
        >
          Recent News
        </Link>{" "}
        — use locality filters inside.
      </div>
    </div>
  );
}
