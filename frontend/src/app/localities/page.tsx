"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockRegions } from "@/lib/mock-data";

export default function LocalitiesPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const articles = useMemo(() => {
    const base = mockArticles.filter(
      (article) => article.regions && article.regions.length > 0,
    );
    if (!selected) return base;
    return base.filter((article) =>
      article.regions?.some((region) => region.id === selected),
    );
  }, [selected]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <section>
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          Localities
        </h1>
        <p className="text-muted text-sm sm:text-base">
          Zone-wise coverage: North Delhi, East Delhi, South Delhi, West
          Delhi, Central Delhi, NCR, and national news.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
            selected === null
              ? "border-charcoal bg-charcoal text-white"
              : "border-border bg-white text-charcoal hover:border-charcoal"
          }`}
        >
          All
        </button>
        {mockRegions.map((region) => (
          <button
            key={region.id}
            type="button"
            onClick={() =>
              setSelected((current) => (current === region.id ? null : region.id))
            }
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              selected === region.id
                ? "border-charcoal bg-charcoal text-white"
                : "border-border bg-white text-charcoal hover:border-charcoal"
            }`}
          >
            {region.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>

      {articles.length === 0 && (
        <div className="text-center py-12 bg-cream border border-border rounded-lg">
          <p className="text-muted text-base sm:text-lg">
            No articles for this locality yet.
          </p>
        </div>
      )}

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
