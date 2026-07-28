"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import SearchBar from "@/components/SearchBar";
import NewsFiltersModal, {
  NewsDatePreset,
  NewsFilterState,
} from "@/components/NewsFiltersModal";
import { fuzzySearch } from "@/lib/fuzzySearch";
import { fetchArticles, fetchRegions, fetchCommunities, fetchCategories } from "@/lib/api";
import { Article, Region, Community, Category } from "@/types";

const initialFilters: NewsFilterState = {
  datePreset: "all",
  authorQuery: "",
  customStartDate: "",
  customEndDate: "",
  month: null,
  year: null,
  regionIds: [],
  communityIds: [],
  categoryIds: [],
};

function getDateForPreset(preset: NewsDatePreset): Date | null {
  const now = new Date();

  switch (preset) {
    case "lastMonth":
      return new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    case "last2Months":
      return new Date(now.getFullYear(), now.getMonth() - 2, now.getDate());
    case "last3Months":
      return new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
    case "lastYear":
      return new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
    default:
      return null;
  }
}

export default function ArticlesClient() {
  const searchParams = useSearchParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<NewsFilterState>(initialFilters);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  useEffect(() => {
    const regionSlug = searchParams.get("region");
    const communitySlug = searchParams.get("community");
    const categorySlug = searchParams.get("category");
    if (!regionSlug && !communitySlug && !categorySlug) return;

    setFilters((prev) => {
      const next = { ...prev };
      const region = regions.find((item) => item.slug === regionSlug);
      const community = communities.find((item) => item.slug === communitySlug);
      const category = categories.find((item) => item.slug === categorySlug);
      if (region) next.regionIds = [region.id];
      if (community) next.communityIds = [community.id];
      if (category) next.categoryIds = [category.id];
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions, communities, categories]);

  useEffect(() => {
    let active = true;

    async function loadArticles() {
      try {
        const [articlesRes, regionsRes, communitiesRes, categoriesRes] =
          await Promise.all([
            fetchArticles({ limit: 200 }),
            fetchRegions(),
            fetchCommunities(),
            fetchCategories(),
          ]);

        if (active) {
          setArticles(articlesRes.data ?? []);
          setRegions(regionsRes.data ?? []);
          setCommunities(communitiesRes.data ?? []);
          setCategories(categoriesRes.data ?? []);
        }
      } catch {
        if (active) {
          setArticles([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadArticles();

    return () => {
      active = false;
    };
  }, []);

  const filteredArticles = useMemo(() => {
    let nextArticles = [...articles].filter((article) => article.isPublished);

    if (filters.authorQuery.trim()) {
      const normalizedAuthorQuery = filters.authorQuery.trim().toLowerCase();
      nextArticles = nextArticles.filter((article) =>
        (article.author ?? "").toLowerCase().includes(normalizedAuthorQuery),
      );
    }

    const presetStartDate = getDateForPreset(filters.datePreset);
    if (presetStartDate) {
      nextArticles = nextArticles.filter(
        (article) =>
          new Date(article.createdAt).getTime() >= presetStartDate.getTime(),
      );
    }

    if (filters.datePreset === "custom") {
      const customStart = filters.customStartDate
        ? new Date(filters.customStartDate)
        : null;
      const customEnd = filters.customEndDate
        ? new Date(filters.customEndDate)
        : null;

      nextArticles = nextArticles.filter((article) => {
        const articleDate = new Date(article.createdAt).getTime();
        if (customStart && articleDate < customStart.getTime()) {
          return false;
        }
        if (customEnd) {
          const endOfDay = new Date(customEnd);
          endOfDay.setHours(23, 59, 59, 999);
          if (articleDate > endOfDay.getTime()) {
            return false;
          }
        }
        return true;
      });
    }

    if (filters.month || filters.year) {
      nextArticles = nextArticles.filter((article) => {
        const articleDate = new Date(article.createdAt);
        if (filters.month && articleDate.getMonth() + 1 !== filters.month) {
          return false;
        }
        if (filters.year && articleDate.getFullYear() !== filters.year) {
          return false;
        }
        return true;
      });
    }

    if (filters.regionIds.length > 0) {
      nextArticles = nextArticles.filter((article) =>
        article.regions?.some((region) => filters.regionIds.includes(region.id)),
      );
    }

    if (filters.communityIds.length > 0) {
      nextArticles = nextArticles.filter((article) =>
        article.communities?.some((community) =>
          filters.communityIds.includes(community.id),
        ),
      );
    }

    if (filters.categoryIds.length > 0) {
      nextArticles = nextArticles.filter((article) =>
        article.categories?.some((category) =>
          filters.categoryIds.includes(category.id),
        ),
      );
    }

    if (searchQuery.trim()) {
      const searchResults = fuzzySearch(searchQuery, nextArticles);
      nextArticles = searchResults.map((result) => result.item);
    }

    return nextArticles.sort((a, b) => {
      if (a.isHighlighted !== b.isHighlighted) {
        return a.isHighlighted ? -1 : 1;
      }

      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [articles, filters, searchQuery]);

  const groupedArticles = useMemo(() => {
    const grouped = new Map<string, Article[]>();

    filteredArticles.forEach((article) => {
      const current = grouped.get(article.editionId) ?? [];
      current.push(article);
      grouped.set(article.editionId, current);
    });

    return Array.from(grouped.entries()).sort((a, b) => {
      const editionA = a[1][0]?.edition;
      const editionB = b[1][0]?.edition;
      const dateA = editionA ? new Date(editionA.createdAt).getTime() : 0;
      const dateB = editionB ? new Date(editionB.createdAt).getTime() : 0;
      return dateB - dateA;
    });
  }, [filteredArticles]);

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);

  const handleReset = useCallback(() => {
    setSearchQuery("");
    setFilters(initialFilters);
  }, []);

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const toggleRegion = (id: string) =>
    setFilters((prev) => ({ ...prev, regionIds: toggleId(prev.regionIds, id) }));
  const toggleCommunity = (id: string) =>
    setFilters((prev) => ({ ...prev, communityIds: toggleId(prev.communityIds, id) }));
  const toggleCategory = (id: string) =>
    setFilters((prev) => ({ ...prev, categoryIds: toggleId(prev.categoryIds, id) }));

  const activeFilters = useMemo(() => {
    const labels: string[] = [];
    const dateLabels: Record<NewsDatePreset, string> = {
      all: "",
      lastMonth: "Last 1 month",
      last2Months: "Last 2 months",
      last3Months: "Last 3 months",
      lastYear: "Last 1 year",
      custom: "Custom range",
    };

    if (filters.datePreset !== "all") {
      labels.push(dateLabels[filters.datePreset]);
    }

    if (filters.authorQuery.trim()) {
      labels.push(`Author: ${filters.authorQuery.trim()}`);
    }

    if (filters.month || filters.year) {
      const monthName = filters.month
        ? new Date(2000, filters.month - 1, 1).toLocaleDateString("en-IN", {
            month: "long",
          })
        : "";
      labels.push([monthName, filters.year].filter(Boolean).join(" "));
    }

    filters.regionIds.forEach((id) => {
      const region = regions.find((item) => item.id === id);
      if (region) labels.push(region.name);
    });

    filters.communityIds.forEach((id) => {
      const community = communities.find((item) => item.id === id);
      if (community) labels.push(community.name);
    });

    filters.categoryIds.forEach((id) => {
      const category = categories.find((item) => item.id === id);
      if (category) labels.push(category.name);
    });

    return labels;
  }, [filters, regions, communities, categories]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-8">
      <nav className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">
          ← Home
        </Link>
      </nav>
      <section className="mb-6 sm:mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          News
        </h1>
        <p className="text-muted text-sm sm:text-base">
          All published news articles are available here — public interest,
          education, sports, politics, and more.
        </p>
      </section>

      <hr className="newspaper-divider" />

      <section className="py-5 sm:py-8">
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end gap-3">
            <div className="flex-1">
              <SearchBar
                onSearch={handleSearch}
                onFilterClick={() => setIsFiltersOpen(true)}
                placeholder="Search by title, author, or news..."
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted w-16 shrink-0">Area</span>
              {regions.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => toggleRegion(region.id)}
                  className={`rounded-full border px-3 py-1 text-xs sm:text-sm font-medium transition-colors ${
                    filters.regionIds.includes(region.id)
                      ? "border-charcoal bg-charcoal text-white"
                      : "border-border bg-white text-charcoal hover:border-charcoal"
                  }`}
                >
                  {region.name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted w-16 shrink-0">Community</span>
              {communities.map((community) => (
                <button
                  key={community.id}
                  type="button"
                  onClick={() => toggleCommunity(community.id)}
                  className={`rounded-full border px-3 py-1 text-xs sm:text-sm font-medium transition-colors ${
                    filters.communityIds.includes(community.id)
                      ? "border-gold bg-gold text-white"
                      : "border-border bg-white text-charcoal hover:border-gold"
                  }`}
                >
                  {community.name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted w-16 shrink-0">Category</span>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  className={`rounded-full border px-3 py-1 text-xs sm:text-sm font-medium transition-colors ${
                    filters.categoryIds.includes(category.id)
                      ? "border-newspaper-red bg-newspaper-red text-white"
                      : "border-border bg-white text-charcoal hover:border-newspaper-red"
                  }`}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </div>

          {(searchQuery || activeFilters.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted">
              <span className="font-medium text-charcoal">Active filters:</span>
              {searchQuery && (
                <span className="rounded-full bg-cream-dark px-3 py-1">
                  Search: {searchQuery}
                </span>
              )}
              {activeFilters.map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-cream-dark px-3 py-1"
                >
                  {label}
                </span>
              ))}
              <button
                onClick={handleReset}
                className="rounded-full border border-border px-3 py-1 text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
              >
                Reset
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 text-sm text-muted">
            <p>
              {loading
                ? "Loading news..."
                : `${filteredArticles.length} news articles found`}
            </p>
            <p className="hidden sm:block text-right">
              News from the latest edition and higher-scored stories appear
              first.
            </p>
          </div>
        </div>

        <div className="mt-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="h-64 rounded-lg border border-border bg-white animate-pulse"
                />
              ))}
            </div>
          ) : filteredArticles.length > 0 ? (
            <div className="space-y-8">
              {groupedArticles.map(([editionId, editionArticles]) => {
                const edition = editionArticles[0]?.edition;

                return (
                  <section key={editionId}>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <h2 className="text-lg sm:text-xl font-bold text-charcoal border-b-2 border-newspaper-red pb-2 flex-1 min-w-0">
                        Edition: {edition?.title}
                      </h2>
                      <span className="text-xs sm:text-sm text-muted whitespace-nowrap">
                        {editionArticles.length} articles
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {editionArticles.map((article) => (
                        <ArticleCard
                          key={article.id}
                          article={article}
                          variant="compact"
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-12 bg-cream border border-border rounded-lg">
              <p className="text-muted text-base sm:text-lg">
                {searchQuery || activeFilters.length > 0
                  ? "No news found. Please change your filters or search."
                  : "No news available."}
              </p>
              {(searchQuery || activeFilters.length > 0) && (
                <button
                  onClick={handleReset}
                  className="mt-4 px-4 py-2 bg-newspaper-red text-white rounded hover:bg-red-700 transition-colors text-sm"
                >
                  View all news
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <NewsFiltersModal
        open={isFiltersOpen}
        filters={filters}
        onClose={() => setIsFiltersOpen(false)}
        onChange={setFilters}
        onReset={handleReset}
      />
    </div>
  );
}
