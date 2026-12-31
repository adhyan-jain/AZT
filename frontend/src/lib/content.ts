import { unstable_rethrow } from "next/navigation";
import { fetchArticles, fetchCurrentIssue, fetchEditions } from "@/lib/api";
import { currentIssue } from "@/lib/issues";
import type { Article, Edition } from "@/types";

/** `null` means the request failed; `[]` means there really is nothing. */
export async function loadEditions(): Promise<Edition[] | null> {
  try {
    return (await fetchEditions()).data ?? [];
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

export async function loadArticles(limit = 100): Promise<Article[] | null> {
  try {
    return (await fetchArticles({ limit })).data ?? [];
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

/** Every published story, a page at a time: the API returns at most 100 per request. */
export async function loadAllArticles(options?: { order: "published"; recent: "true" }, cap = Infinity): Promise<Article[] | null> {
  try {
    const all: Article[] = [];
    for (let page = 1; ; page++) {
      const { data = [], total = 0 } = await fetchArticles({ limit: 100, page, ...options });
      all.push(...data);
      if (!data.length || all.length >= total || all.length >= cap) return all.slice(0, cap);
    }
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

/** The issue to feature. `undefined`: none yet. `null`: could not load. */
export async function loadCurrentIssue(): Promise<{ edition: Edition; late: boolean } | null | undefined> {
  try {
    const { data, ...rest } = await fetchCurrentIssue();
    const found = (data ?? rest) as { current?: Edition | null; latest?: Edition | null; isLate?: boolean };
    const edition = found.current ?? found.latest;
    return edition ? { edition, late: !!found.isLate } : undefined;
  } catch (err) {
    unstable_rethrow(err);
    // Older backends have no /editions/current.
    const editions = await loadEditions();
    return editions && (currentIssue(editions) ?? undefined);
  }
}
