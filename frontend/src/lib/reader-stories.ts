import type { Article } from "../types";
import { mediaUrl } from "./site-content.ts";
import { plainText } from "./text.ts";

export type StoryCircle = { label: string; hidden: boolean; storyIds: number[]; cover: string | null };
type ReaderStory = {
  id: string | number; isPublished: boolean; featuredImage?: string | null; publication?: string;
};

export function resolveStoryCircles<T extends ReaderStory>(circles: readonly StoryCircle[], articles: readonly T[]) {
  const byId = new Map(articles.filter((story) => story.isPublished && story.publication !== "WITHDRAWN")
    .map((story) => [String(story.id), story]));
  return circles.flatMap(({ label, hidden, cover, storyIds }) => {
    if (hidden) return [];
    const stories = storyIds.flatMap((id) => {
      const story = byId.get(String(id));
      return story && (cover || story.featuredImage) ? [story] : [];
    });
    const picture = cover ? mediaUrl(cover) : stories[0]?.featuredImage;
    return stories.length && picture ? [{ label, cover: picture, stories }] : [];
  });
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
