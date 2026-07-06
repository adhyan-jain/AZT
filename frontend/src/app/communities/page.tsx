import { Metadata } from "next";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockCommunities } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Communities",
  description: "Community-focused reporting for Delhi NCR",
};

export default function CommunitiesPage() {
  const articles = mockArticles.filter(
    (article) => article.communities && article.communities.length > 0,
  );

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
        {mockCommunities.map((community) => (
          <span
            key={community.id}
            className="rounded-full border border-border bg-white px-3 py-1 text-sm font-medium"
          >
            {community.name}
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
        for more community stories.
      </div>
    </div>
  );
}
