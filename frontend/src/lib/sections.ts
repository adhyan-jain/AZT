import type { Article } from "../types";

/** Topic pages whose category slugs differ from the page slug (backend/scripts/seed-categories.ts). */
const ALIASES: Record<string, string[]> = { "parv-tyohar": ["festivals", "janmashtami"] };

/** Published stories for a topic page. Taxonomy can match by slug or name. */
export function topicStories(topic: { slug: string; label: string; tag?: string }, articles: Article[]) {
  const slugs = [topic.slug, ...(ALIASES[topic.slug] ?? [])];
  return articles.filter(
    (a) =>
      a.isPublished &&
      [...(a.communities ?? []), ...(a.regions ?? []), ...(a.categories ?? []), ...(a.tags ?? [])].some(
        (t) => slugs.includes(t.slug) || t.name.trim() === (topic.tag ?? topic.label),
      ),
  );
}

/**
 * Stories for a home section. Ones not already shown above come first, then
 * repeats, so a section never claims to be empty while stories exist.
 */
export function sectionStories<T extends { id: string }>(all: T[], shown: Set<string>, match: (a: T) => boolean) {
  const tagged = all.filter(match);
  return [...tagged.filter((a) => !shown.has(a.id)), ...tagged.filter((a) => shown.has(a.id))];
}
