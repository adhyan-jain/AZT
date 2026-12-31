import { unstable_rethrow } from "next/navigation";
import type { HomeData } from "@/components/azt/home-blocks";
import { api, fetchArticles } from "./api";
import { loadArticles, loadCurrentIssue, loadEditions } from "./content";
import { publicEvents } from "./events-api";
import type { EventListItem, List } from "./events";
import type { HomeBlock } from "./home-blocks";
import { loadSiteList, loadSitePage } from "./site-api";
import type { Article } from "@/types";
import type { GalleryCard, Timeline, Video } from "./site-content";

export async function loadHomeData(blocks: HomeBlock[]): Promise<HomeData> {
  const types = new Set(blocks.map((block) => block.type));
  const contains = (type: HomeBlock["type"]) => types.has(type);
  const ids = [...new Set(blocks.flatMap((block) => block.pinnedIds))];
  const eventParams = new URLSearchParams({ time: "upcoming", limit: "30" });
  const collections = [...new Set(blocks.flatMap((block) => block.type === "topic" && block.collectionSlug ? [block.collectionSlug] : []))];
  const stories = (filters: Parameters<typeof fetchArticles>[0]) => fetchArticles({ ...filters, limit: 100 })
    .then(({ data }: { data: Article[] }) => data, (error) => { unstable_rethrow(error); return null; });
  const pinsRequest = Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
    stories({ ids: ids.slice(i * 100, (i + 1) * 100).join(",") })));
  const topicsRequest = Promise.all(collections.map(async (collection) => [collection, await stories({ collection })] as const));
  const [articles, pins, topics, issue, archive, events, gallery, videos, introduction, achievements] = await Promise.all([
    loadArticles(), pinsRequest, topicsRequest,
    contains("issue") ? loadCurrentIssue() : undefined,
    contains("archive") ? loadEditions() : undefined,
    contains("events") ? (typeof window === "undefined" ? publicEvents(eventParams) : api.get<List<EventListItem>>(`/api/events?${eventParams}`, { anonymous: true })).then((result) => result.data, (error) => { unstable_rethrow(error); return null; }) : undefined,
    contains("gallery") ? loadSiteList<GalleryCard>("/galleries?limit=30") : undefined,
    contains("videos") ? loadSiteList<Video>("/videos?limit=30") : undefined,
    contains("introduction") ? loadSitePage("about") : undefined,
    contains("achievements") ? loadSiteList<Timeline>("/timeline?limit=30") : undefined,
  ]);
  return { articles, pins: pins.flatMap((rows) => rows ?? []), topics: Object.fromEntries(topics), issue: issue === null ? null : issue?.edition, late: issue?.late, archive, events, gallery, videos, introduction, achievements };
}
