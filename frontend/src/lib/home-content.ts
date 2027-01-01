import { resolveHomeBlocks, type HomeBlock } from "./home-blocks";
import type { EventListItem } from "./events";
import type { GalleryCard, StaticPage, Timeline, Video } from "./site-content";
import type { Article, Edition } from "@/types";

export type HomeData = {
  articles: Article[] | null;
  pins?: Article[];
  circlesFailed?: boolean;
  topics?: Record<string, Article[] | null>;
  events?: EventListItem[] | null;
  issue?: Edition | null;
  late?: boolean;
  archive?: Edition[] | null;
  gallery?: GalleryCard[] | null;
  videos?: Video[] | null;
  introduction?: StaticPage | null;
  achievements?: Timeline[] | null;
};

export function resolveHomeContent(blocks: HomeBlock[], data: HomeData, now: number, editorial: boolean) {
  const isEmpty = ({ type }: HomeBlock) => {
    switch (type) {
      case "issue": return !data.issue;
      case "archive": return !data.archive?.length;
      case "events": return !data.events?.length;
      case "gallery": return !data.gallery?.length;
      case "videos": return !data.videos?.length;
      case "introduction": return !data.introduction;
      case "achievements": return !data.achievements?.length;
      default: return false;
    }
  };
  return resolveHomeBlocks(
    blocks, data.articles ?? [], now, (story, block) => !!(block.feed && story[block.feed]?.length),
    data.pins, (block) => block.collectionSlug ? data.topics?.[block.collectionSlug] ?? undefined : undefined, editorial ? isEmpty : undefined,
  );

}
