"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockCommunities } from "@/lib/mock-data";

export default function CommunitiesPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const articles = useMemo(() => {
    const base = mockArticles.filter(
      (article) => article.communities && article.communities.length > 0,
    );
    if (!selected) return base;
    return base.filter((article) =>
      article.communities?.some((community) => community.id === selected),
    );
  }, [selected]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <section>
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          Communities
        </h1>
        <p className="text-muted text-sm sm:text-base">
          Community news for Delhi and national — religious, social, and
          political coverage. No local reporting here.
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
        {mockCommunities.map((community) => (
          <button
            key={community.id}
            type="button"
            onClick={() =>
              setSelected((current) =>
                current === community.id ? null : community.id,
              )
            }
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              selected === community.id
                ? "border-charcoal bg-charcoal text-white"
                : "border-border bg-white text-charcoal hover:border-charcoal"
            }`}
          >
            {community.name}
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
            No articles for this community yet.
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
        for more community stories.
      </div>
    </div>
  );
}
