"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockCategories } from "@/lib/mock-data";

export default function CategoriesPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const articles = useMemo(() => {
    const base = mockArticles.filter(
      (article) => article.categories && article.categories.length > 0,
    );
    if (!selected) return base;
    return base.filter((article) =>
      article.categories?.some((category) => category.id === selected),
    );
  }, [selected]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <section>
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          Categories
        </h1>
        <p className="text-muted text-sm sm:text-base">
          Festivals, religious and patriotic coverage, politics, and other
          recurring sections.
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
        {mockCategories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() =>
              setSelected((current) =>
                current === category.id ? null : category.id,
              )
            }
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              selected === category.id
                ? "border-charcoal bg-charcoal text-white"
                : "border-border bg-white text-charcoal hover:border-charcoal"
            }`}
          >
            {category.name}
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
            No articles in this category yet.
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
        for more stories.
      </div>
    </div>
  );
}
