"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import EditionCard from "@/components/EditionCard";
import { fetchArticles, fetchEditions, fetchRegions, fetchDirectoryReleases } from "@/lib/api";
import { Article, Edition, Region } from "@/types";

const HERO_SIZE = 4;
const LOAD_MORE_STEP = 8;

interface DirectoryRelease {
  id: number;
  title: string;
  description: string | null;
  releaseDate: string | null;
  pdfUrl: string;
}

function byNewest(a: Article, b: Article) {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

export default function HomePage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [directoryReleases, setDirectoryReleases] = useState<DirectoryRelease[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [articlesRes, editionsRes, regionsRes, directoryRes] = await Promise.all([
          fetchArticles({ limit: 100 }),
          fetchEditions(),
          fetchRegions(),
          fetchDirectoryReleases(),
        ]);
        if (!active) return;
        setArticles(articlesRes.data ?? []);
        setEditions(editionsRes.data ?? []);
        setRegions(regionsRes.data ?? []);
        setDirectoryReleases(directoryRes.data ?? []);
      } catch {
        if (active) {
          setArticles([]);
          setEditions([]);
          setRegions([]);
          setDirectoryReleases([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  const latestEdition = editions[0];

  const publishedArticles = useMemo(
    () => articles.filter((article) => article.isPublished),
    [articles],
  );

  const highlightedArticles = useMemo(
    () =>
      [...publishedArticles]
        .filter((article) => article.isHighlighted)
        .sort(byNewest),
    [publishedArticles],
  );

  const nonHighlightedArticles = useMemo(
    () =>
      [...publishedArticles]
        .filter((article) => !article.isHighlighted)
        .sort(byNewest),
    [publishedArticles],
  );

  // Hero pool: highlighted articles first; if there aren't enough of them,
  // backfill remaining hero slots with the most recent non-highlighted articles
  // so the homepage never looks sparse.
  const heroPool = useMemo(() => {
    if (highlightedArticles.length >= HERO_SIZE) {
      return highlightedArticles.slice(0, HERO_SIZE);
    }
    const backfillCount = HERO_SIZE - highlightedArticles.length;
    return [
      ...highlightedArticles,
      ...nonHighlightedArticles.slice(0, backfillCount),
    ];
  }, [highlightedArticles, nonHighlightedArticles]);

  const heroIds = useMemo(() => new Set(heroPool.map((a) => a.id)), [heroPool]);
  const featuredArticle = heroPool[0];
  const sideArticles = heroPool.slice(1, 4);

  // Remaining pool for "load more": everything not already shown in the hero,
  // ordered most-recent-first (highlighted articles beyond the hero pool still
  // rank above older non-highlighted ones, matching the backend ordering).
  const loadMorePool = useMemo(
    () =>
      [...highlightedArticles, ...nonHighlightedArticles]
        .filter((article) => !heroIds.has(article.id))
        .sort((a, b) => {
          if (a.isHighlighted !== b.isHighlighted) {
            return a.isHighlighted ? -1 : 1;
          }
          return byNewest(a, b);
        }),
    [highlightedArticles, nonHighlightedArticles, heroIds],
  );

  const [visibleCount, setVisibleCount] = useState(LOAD_MORE_STEP);
  const visibleLoadMoreArticles = loadMorePool.slice(0, visibleCount);
  const hasMore = visibleCount < loadMorePool.length;

  const communityArticles = articles.filter(
    (article) => article.communities && article.communities.length > 0,
  );
  const localityArticles = articles.filter(
    (article) => article.regions && article.regions.length > 0,
  );

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-6">
        <p className="text-muted text-center py-12">Loading...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-6 space-y-6 sm:space-y-8">
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-9 order-1">
          <div className="bg-white border border-border p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="section-title text-base sm:text-lg mb-0">
                Top Story
              </h2>
              <Link
                href="/articles"
                className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
              >
                Recent News
              </Link>
            </div>
            {featuredArticle && (
              <ArticleCard article={featuredArticle} variant="featured" />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
              {sideArticles.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          </div>
        </div>

        <aside className="xl:col-span-3 order-2">
          <div className="bg-white border border-border p-4 h-full flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="section-title text-base mb-0">Digital Paper</h2>
              <Link
                href="/newspapers"
                className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
              >
                Open
              </Link>
            </div>
            {latestEdition && (
              <div className="flex-1 min-h-0">
                <EditionCard edition={latestEdition} variant="large" />
              </div>
            )}
          </div>
        </aside>
      </section>

      <section className="bg-white border border-border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="section-title text-base sm:text-lg mb-0">
            Communities
          </h2>
          <Link
            href="/articles"
            className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
          >
            More
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {articles
            .filter(
              (article) =>
                article.communities && article.communities.length > 0,
            )
            .flatMap((article) => article.communities ?? [])
            .slice(0, 8)
            .map((community) => (
              <span
                key={community.id}
                className="rounded-full border border-border bg-cream px-3 py-1 text-sm font-medium"
              >
                {community.name}
              </span>
            ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
          {communityArticles.slice(0, 4).map((article) => (
            <ArticleCard
              key={article.id}
              article={article}
              variant="compact"
            />
          ))}
        </div>
      </section>

      <section className="bg-white border border-border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="section-title text-base sm:text-lg mb-0">
            Localities
          </h2>
          <Link
            href="/articles"
            className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
          >
            More
          </Link>
        </div>
        <div className="flex flex-wrap gap-2 mb-4">
          {regions.map((region) => (
            <span
              key={region.id}
              className="px-3 py-1 rounded-full bg-charcoal text-white text-sm"
            >
              {region.name}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {localityArticles.slice(0, 4).map((article) => (
            <ArticleCard
              key={article.id}
              article={article}
              variant="compact"
            />
          ))}
        </div>
      </section>

      <section className="bg-white border border-border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="section-title text-base sm:text-lg mb-0">
            Recent News
          </h2>
          <Link
            href="/articles"
            className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
          >
            All News
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {visibleLoadMoreArticles.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
        {visibleLoadMoreArticles.length === 0 && (
          <p className="text-sm text-muted text-center py-6">
            No more news to show right now.
          </p>
        )}
        {hasMore && (
          <div className="flex justify-center mt-5">
            <button
              onClick={() =>
                setVisibleCount((count) => count + LOAD_MORE_STEP)
              }
              className="bg-charcoal text-white px-6 py-2.5 text-sm font-semibold hover:bg-newspaper-red transition-colors rounded"
            >
              Load more
            </button>
          </div>
        )}
      </section>

      <section className="bg-white border border-border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="section-title text-base sm:text-lg mb-0">
            Directories
          </h2>
          <Link
            href="/directory"
            className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
          >
            View directory
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {directoryReleases.slice(0, 3).map((dir) => (
            <div
              key={dir.id}
              className="bg-white border border-border p-4 flex flex-col h-full"
            >
              <h3 className="font-semibold text-sm text-charcoal">
                {dir.title}
              </h3>
              {dir.description && (
                <p className="text-xs text-muted mt-1">{dir.description}</p>
              )}
              {dir.releaseDate && (
                <p className="text-xs text-muted mt-2">
                  Published:{" "}
                  {new Date(dir.releaseDate).toLocaleDateString("en-GB")}
                </p>
              )}
              <div className="mt-3">
                <a
                  href={dir.pdfUrl}
                  className="inline-block bg-charcoal text-white text-center py-1.5 px-3 text-sm font-semibold hover:bg-newspaper-red transition-colors rounded"
                  target="_blank"
                  rel="noreferrer"
                >
                  Download PDF
                </a>
              </div>
            </div>
          ))}
          {directoryReleases.length === 0 && (
            <p className="text-sm text-muted col-span-full">
              No directory releases yet.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
