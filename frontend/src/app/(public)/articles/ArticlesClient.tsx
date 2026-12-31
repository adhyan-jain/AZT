"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Breadcrumb, SectionTitle } from "@/components/azt/heading";
import { EmptyState, LoadingState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import StoryItem from "@/components/azt/story-item";
import NewsFiltersModal, { type NewsDatePreset, type NewsFilterState, presetLabels } from "@/components/NewsFiltersModal";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { janakpuriSearch } from "@/lib/subjects";
import { Input } from "@/components/ui/fields";
import { fetchArticles, fetchCategories, fetchCommunities, fetchRegions } from "@/lib/api";
import { fuzzySearch } from "@/lib/fuzzySearch";
import { formatDate, issueRange } from "@/lib/issues";
import type { Article, Category, Community, Region } from "@/types";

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
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<NewsFilterState>(initialFilters);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [nextPage, setNextPage] = useState(2);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");

  useEffect(() => {
    let active = true;

    Promise.all([fetchArticles({ limit: 100 }), fetchRegions(), fetchCommunities(), fetchCategories()]).then(
      ([a, r, co, ca]) => {
        if (!active) return;
        setArticles(a.data ?? []);
        setTotal(a.total ?? 0);
        setNextPage(2);
        setRegions(r.data ?? []);
        setCommunities(co.data ?? []);
        setCategories(ca.data ?? []);
        // ?region= ?community= ?category= preselect a filter once the lists are known.
        const pick = (list: { id: string; slug: string }[] | undefined, key: string) =>
          list?.filter((i) => i.slug === searchParams.get(key)).map((i) => i.id) ?? [];
        setFilters((prev) => ({
          ...prev,
          regionIds: pick(r.data, "region"),
          communityIds: pick(co.data, "community"),
          categoryIds: pick(ca.data, "category"),
        }));
        setStatus("ready");
      },
      () => active && setStatus("failed"),
    );

    return () => {
      active = false;
    };
  }, [searchParams, attempt]);

  async function loadMore() {
    setMore("loading");
    try {
      const res = await fetchArticles({ limit: 100, page: nextPage });
      const added: Article[] = res.data ?? [];
      setArticles((prev) => [...prev, ...added.filter((a) => !prev.some((p) => p.id === a.id))]);
      // An empty page ends the list even if the total has since shrunk.
      setTotal(added.length ? (res.total ?? 0) : 0);
      setNextPage(nextPage + 1);
      setMore("idle");
    } catch {
      setMore("failed");
    }
  }
  const hasMore = status === "ready" && total > (nextPage - 1) * 100;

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

  const reset = useCallback(() => {
    setSearchQuery("");
    setFilters(initialFilters);
  }, []);

  const toggle = (key: "regionIds" | "communityIds" | "categoryIds", id: string) =>
    setFilters((prev) => ({
      ...prev,
      [key]: prev[key].includes(id) ? prev[key].filter((x) => x !== id) : [...prev[key], id],
    }));

  const extra = [
    filters.datePreset !== "all" && presetLabels[filters.datePreset],
    filters.authorQuery.trim() && `लेखक: ${filters.authorQuery.trim()}`,
    (filters.month || filters.year) &&
      [filters.month && formatDate(new Date(2000, filters.month - 1, 15), { month: "long" }), filters.year].filter(Boolean).join(" "),
  ].filter(Boolean);
  const filtering =
    !!searchQuery || extra.length > 0 || filters.regionIds.length + filters.communityIds.length + filters.categoryIds.length > 0;

  const chipRows = [
    { label: "इलाका", key: "regionIds", items: regions },
    { label: "समाज", key: "communityIds", items: communities },
    { label: "विषय", key: "categoryIds", items: categories },
  ] as const;

  return (
    <div className="page-wrap py-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Latest News" }]} />
      <h1 className="mb-4 font-heading text-headline-lead">Latest News</h1>

      <div id="search" className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            name="q"
            aria-label="खबर खोजें"
            placeholder="शीर्षक, लेखक या खबर खोजें…"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="!pl-10"
          />
        </div>
        <Button variant="secondary" onClick={() => setIsFiltersOpen(true)}>
          <SlidersHorizontal aria-hidden className="size-5" />
          छाँटें
        </Button>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {chipRows.map(
          (row) =>
            (row.items.length > 0 || row.key === "regionIds") && (
              <div key={row.key} role="group" aria-label={row.label} className="flex flex-wrap items-center gap-2">
                <span className="w-14 text-meta font-semibold text-muted">{row.label}</span>
                {row.items.map((item) => (
                  <FilterChip key={item.id} selected={filters[row.key].includes(item.id)} onClick={() => toggle(row.key, item.id)}>
                    {item.name}
                  </FilterChip>
                ))}
                {row.key === "regionIds" && !row.items.some((item) => item.slug === "janakpuri") && (
                  <Link className="inline-flex min-h-11 items-center px-3 underline" href={janakpuriSearch}>जनकपुरी</Link>
                )}
              </div>
            ),
        )}
      </div>

      <div className="mt-3 flex min-h-11 flex-wrap items-center gap-3 border-b-2 border-charcoal">
        <p role="status" className="text-meta text-muted">
          {status === "ready" && `${filteredArticles.length} खबरें${extra.length ? ` · ${extra.join(", ")}` : ""}`}
        </p>
        {filtering && (
          <Button variant="link" onClick={reset}>
            सब हटाएँ
          </Button>
        )}
      </div>

      <div className="mt-6">
        {status === "loading" ? (
          <LoadingState rows={4} />
        ) : status === "failed" ? (
          <LoadError
            message="खबरें लोड नहीं हो सकीं।"
            onRetry={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
          />
        ) : filteredArticles.length === 0 ? (
          <EmptyState title={filtering ? "इस खोज से कोई खबर नहीं मिली" : "अभी कोई खबर प्रकाशित नहीं हुई है"}>
            {filtering && <Button onClick={reset}>सभी खबरें देखें</Button>}
          </EmptyState>
        ) : (
          groupedArticles.map(([editionId, list]) => (
            <section key={editionId ?? "standalone"} className="mb-10">
              <SectionTitle>{list[0]?.edition ? `Issue: ${issueRange(list[0].edition)}` : "Other News"}</SectionTitle>
              <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((article) => (
                  <li key={article.id} className="border-b border-border py-4">
                    <StoryItem article={article} image />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {hasMore && (
          <div className="flex flex-col items-center gap-2">
            {filtering && <p className="text-meta text-muted">खोज और छँटाई अभी सिर्फ़ लोड हुई खबरों में है।</p>}
            {more === "failed" && (
              <p role="alert" className="text-meta">
                और खबरें लोड नहीं हो सकीं।
              </p>
            )}
            <Button variant="secondary" busy={more === "loading"} onClick={loadMore}>
              और खबरें लोड करें
            </Button>
          </div>
        )}
      </div>

      <NewsFiltersModal open={isFiltersOpen} filters={filters} onClose={() => setIsFiltersOpen(false)} onChange={setFilters} onReset={reset} />
    </div>
  );
}
