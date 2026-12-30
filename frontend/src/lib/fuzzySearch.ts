/**
 * Simple fuzzy search implementation
 * Matches if search characters appear in order in the text
 */
export function fuzzySearch<T extends { title: string; excerpt: string; author?: string }>(
  query: string,
  items: T[],
  limit: number = 100,
): Array<{ item: T; score: number }> {
  if (!query.trim()) {
    return items.map((item) => ({ item, score: 0 }));
  }

  const normalizedQuery = query.toLowerCase();

  const results = items
    .map((item) => {
      const searchText =
        `${item.title} ${item.excerpt} ${item.author ?? ""}`.toLowerCase();
      let score = 0;

      // Exact match in title
      if (item.title.toLowerCase().includes(normalizedQuery)) {
        score += 100;
      }

      if (item.author?.toLowerCase().includes(normalizedQuery)) {
        score += 80;
      }

      // Word match at start
      if (searchText.startsWith(normalizedQuery)) {
        score += 50;
      }

      // Fuzzy match
      let queryIndex = 0;
      for (
        let i = 0;
        i < searchText.length && queryIndex < normalizedQuery.length;
        i++
      ) {
        if (searchText[i] === normalizedQuery[queryIndex]) {
          score += 1;
          queryIndex++;
        }
      }

      // Only include if fuzzy match was successful
      return queryIndex === normalizedQuery.length ? { item, score } : null;
    })
    .filter((result): result is { item: T; score: number } => result !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return results;
}

/**
 * Levenshtein distance based fuzzy search (alternative)
 * More forgiving but slower
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[len1][len2];
}
