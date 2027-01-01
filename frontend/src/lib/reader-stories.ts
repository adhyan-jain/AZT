import type { Article } from "../types";
import { plainText } from "./text.ts";

export function storyStrip<T extends Pick<Article, "id" | "featuredImage" | "isPublished">>(stories: T[]) {
  return [...new Map(stories.filter((story) => story.isPublished && story.featuredImage).map((story) => [String(story.id), story])).values()].slice(0, 8);
}

type FollowupStory = Pick<Article, "id" | "isPublished" | "regions" | "communities" | "categories" | "tags">;
const topics = ["regions", "communities", "categories", "tags"] as const;

export function articleFollowups<T extends FollowupStory>(article: FollowupStory, stories: T[]) {
  const candidates = stories.filter((story) => story.isPublished && String(story.id) !== String(article.id));
  const related = candidates.filter((story) => topics.some((kind) =>
    story[kind]?.some((topic) => article[kind]?.some(({ id }) => id === topic.id))));
  return { next: related[0] ?? candidates[0], related: related.slice(1, 4) };
}

export function readingMinutes(html: string) {
  const words = plainText(html).match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200c\u200d]*/gu)?.length ?? 0;
  return Math.ceil(words / 180);
}
