import { fetchArticles, fetchEditions } from "@/lib/api";
import type { Article, Edition } from "@/types";

/** `null` means the request failed; `[]` means there really is nothing. */
export async function loadEditions(): Promise<Edition[] | null> {
  try {
    return (await fetchEditions()).data ?? [];
  } catch {
    return null;
  }
}

export async function loadArticles(limit = 100): Promise<Article[] | null> {
  try {
    return (await fetchArticles({ limit })).data ?? [];
  } catch {
    return null;
  }
}
