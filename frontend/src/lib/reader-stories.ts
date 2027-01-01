import type { Article } from "../types";
import { plainText } from "./text.ts";

const storyTopics = [
  { label: "Latest", tags: [] },
  { label: "Jain Samaj", tags: ["जैन समाज"] },
  { label: "Agrawal & Vaishya", tags: ["अग्रवाल समाज", "वैश्य समाज"] },
  { label: "Janakpuri", tags: ["जनकपुरी"] },
  { label: "Delhi Police", tags: ["दिल्ली पुलिस की खबरें"] },
  { label: "Festivals", tags: ["पर्व एवं त्योहार"] },
  { label: "Our Achievements", tags: ["हमारी उपलब्धियां"] },
  { label: "Lifestyle", tags: ["राशिफल", "वास्तुशास्त्र", "स्वाद की दुनिया (रेसिपी)"] },
];

type ReaderStory = Pick<Article, "featuredImage" | "isPublished" | "createdAt" | "firstPublishedAt" | "releasedAt" | "tags"> & {
  id: string | number;
};

const storyTime = (story: ReaderStory) => Date.parse(story.releasedAt ?? story.firstPublishedAt ?? story.createdAt);

export function storyGroups<T extends ReaderStory>(articles: readonly T[]) {
  const byId = new Map<string, T>();
  for (const article of articles) {
    const id = String(article.id);
    if (!byId.has(id)) byId.set(id, article);
  }
  const newest = [...byId.values()].filter((story) => story.isPublished && story.featuredImage)
    .sort((a, b) => storyTime(b) - storyTime(a));
  return storyTopics.flatMap(({ label, tags }) => {
    const stories = (tags.length ? newest.filter((story) => story.tags?.some(({ name }) => tags.includes(name))) : newest).slice(0, 8);
    return stories.length ? [{ label, stories }] : [];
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
