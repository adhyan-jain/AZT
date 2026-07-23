"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import ArticleCard from "@/components/ArticleCard";
import SearchBar from "@/components/SearchBar";
import NewsFiltersModal, {
  NewsDatePreset,
  NewsFilterState,
} from "@/components/NewsFiltersModal";
import { fuzzySearch } from "@/lib/fuzzySearch";
import {
  mockArticles,
  mockEditions,
  mockRegions,
  mockCommunities,
  mockCategories,
} from "@/lib/mock-data";
import { Article } from "@/types";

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

function hydrateArticles(rawArticles: Article[]) {
  return rawArticles.map((article) => ({
    ...article,
    edition: mockEditions.find((edition) => edition.id === article.editionId),
  }));
}

export default function ArticlesClient() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<NewsFilterState>(initialFilters);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadArticles() {
      try {
        const response = await fetch("/data/articles.json");
        if (!response.ok) {
          throw new Error("Failed to fetch article data");
        }

        const data = await response.json();
        const fetchedArticles = Array.isArray(data?.articles)
          ? data.articles
          : [];

        if (active) {
          setArticles(hydrateArticles(fetchedArticles));
        }
      } catch {
        if (active) {
          setArticles(hydrateArticles(mockArticles));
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
      const editionA = mockEditions.find((edition) => edition.id === a[0]);
      const editionB = mockEditions.find((edition) => edition.id === b[0]);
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

  const activeFilters = useMemo(() => {
    const labels: string[] = [];
    const dateLabels: Record<NewsDatePreset, string> = {
      all: "",
      lastMonth: "पिछले 1 महीने",
      last2Months: "पिछले 2 महीने",
      last3Months: "पिछले 3 महीने",
      lastYear: "पिछला 1 साल",
      custom: "कस्टम रेंज",
    };

    if (filters.datePreset !== "all") {
      labels.push(dateLabels[filters.datePreset]);
    }

    if (filters.authorQuery.trim()) {
      labels.push(`लेखक: ${filters.authorQuery.trim()}`);
    }

    if (filters.month || filters.year) {
      const monthName = filters.month
        ? new Date(2000, filters.month - 1, 1).toLocaleDateString("hi-IN", {
            month: "long",
          })
        : "";
      labels.push([monthName, filters.year].filter(Boolean).join(" "));
    }

    filters.regionIds.forEach((id) => {
      const region = mockRegions.find((item) => item.id === id);
      if (region) labels.push(region.name);
    });

    filters.communityIds.forEach((id) => {
      const community = mockCommunities.find((item) => item.id === id);
      if (community) labels.push(community.name);
    });

    filters.categoryIds.forEach((id) => {
      const category = mockCategories.find((item) => item.id === id);
      if (category) labels.push(category.name);
    });

    return labels;
  }, [filters]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-8">
      <section className="mb-6 sm:mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          समाचार
        </h1>
        <p className="text-muted text-sm sm:text-base">
          सभी प्रकाशित समाचार लेख यहाँ उपलब्ध हैं - जनहित, शिक्षा, खेल, राजनीति
          और अन्य।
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
                placeholder="शीर्षक, लेखक, या खबर खोजें..."
              />
            </div>
          </div>

          {(searchQuery || activeFilters.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted">
              <span className="font-medium text-charcoal">सक्रिय फ़िल्टर:</span>
              {searchQuery && (
                <span className="rounded-full bg-cream-dark px-3 py-1">
                  खोज: {searchQuery}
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
                रीसेट
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 text-sm text-muted">
            <p>
              {loading
                ? "समाचार लोड हो रहे हैं..."
                : `${filteredArticles.length} समाचार मिले`}
            </p>
            <p className="hidden sm:block text-right">
              नवीनतम संस्करण की खबरें पहले और अधिक स्कोर वाली खबरें ऊपर दिखाई
              जाती हैं।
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
                const edition = mockEditions.find(
                  (item) => item.id === editionId,
                );

                return (
                  <section key={editionId}>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <h2 className="text-lg sm:text-xl font-bold text-charcoal border-b-2 border-newspaper-red pb-2 flex-1 min-w-0">
                        संस्करण: {edition?.title}
                      </h2>
                      <span className="text-xs sm:text-sm text-muted whitespace-nowrap">
                        {editionArticles.length} खबरें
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
                  ? "कोई समाचार नहीं मिला। कृपया फ़िल्टर या खोज बदलें।"
                  : "कोई समाचार उपलब्ध नहीं है।"}
              </p>
              {(searchQuery || activeFilters.length > 0) && (
                <button
                  onClick={handleReset}
                  className="mt-4 px-4 py-2 bg-newspaper-red text-white rounded hover:bg-red-700 transition-colors text-sm"
                >
                  सभी समाचार देखें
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
