import Link from "next/link";
import { Divider, SectionTitle, TextLink } from "@/components/azt/heading";
import IssueCover from "@/components/azt/issue-cover";
import { ContentBody, ContentState, GalleryCards } from "@/components/azt/site-content";
import StoryItem, { StoryList } from "@/components/azt/story-item";
import VideoPlayer from "@/components/azt/video-player";
import { EventList } from "@/components/events/event-list";
import { buttonClass } from "@/components/ui/button";
import { resolveHomeBlocks, type HomeBlock } from "@/lib/home-blocks";
import LeadingActions from "@/components/shell/leading-actions";
import { formatDate, issueRange, lastDay } from "@/lib/issues";
import type { EventListItem } from "@/lib/events";
import type { GalleryCard, StaticPage, Timeline, Video } from "@/lib/site-content";
import type { Article, Edition } from "@/types";

export type HomeData = {
  articles: Article[] | null;
  pins?: Article[];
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

const sectionLinks: Partial<Record<HomeBlock["type"], string>> = {
  archive: "/archive", events: "/events", gallery: "/gallery", videos: "/videos", introduction: "/about", achievements: "/achievements",
};

export function HomeBlocks({ blocks, data, now }: { blocks: HomeBlock[]; data: HomeData; now: number }) {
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
  const resolved = resolveHomeBlocks(
    blocks, data.articles ?? [], now, (story, block) => !!(block.feed && story[block.feed]?.length),
    data.pins, (block) => block.collectionSlug ? data.topics?.[block.collectionSlug] ?? undefined : undefined, isEmpty,
  );

  return <div className="space-y-6">
    {resolved.map(({ block, stories }, index) => {
      const { type, title, limit } = block;
      let content: React.ReactNode;
      let failed = false;
      if (type === "lead" || type === "latest" || type === "picks" || type === "topic") {
        failed = data.articles === null || (!!block.collectionSlug && data.topics?.[block.collectionSlug] === null);
        if (stories.length) content = type === "lead" ? <>
          <StoryItem article={stories[0]} variant="lead" level={3} />
          <StoryList articles={stories.slice(1)} level={3} />
        </> : <StoryList articles={stories} level={3} />;
      } else if (type === "issue") {
        failed = data.issue === null;
        const issue = data.issue;
        if (!failed && (issue || block.fallback !== "hide")) content = <>
          <LeadingActions href={issue ? `/digital-paper/${issue.slug}` : undefined}
            detail={issue ? `${data.late ? "नवीनतम उपलब्ध अंक · " : ""}${issueRange(issue)}` : "पहला अंक अभी जोड़ा जाना है"} />
          {issue && <div className="mt-3 max-w-52"><IssueCover edition={issue} /></div>}
          {issue && data.late && <p className="mt-2">आख़िरी उपलब्ध अंक {formatDate(lastDay(issue), { month: "long", year: "numeric" })} तक का है।</p>}
        </>;
      } else if (type === "archive") {
        failed = data.archive === null;
        if (data.archive?.length) content = <ul className="flex flex-wrap gap-4">{data.archive.slice(0, limit).map((edition) =>
          <li key={edition.id}><TextLink href={`/digital-paper/${edition.slug}`}>{issueRange(edition)}</TextLink></li>)}</ul>;
      } else if (type === "events") {
        failed = data.events === null;
        if (data.events?.length) content = <EventList events={data.events.slice(0, limit)} />;
      } else if (type === "gallery") {
        failed = data.gallery === null;
        if (data.gallery?.length) content = <GalleryCards galleries={data.gallery.slice(0, limit)} />;
      } else if (type === "videos") {
        failed = data.videos === null;
        if (data.videos?.length) content = <div className="grid gap-6 sm:grid-cols-2">{data.videos.slice(0, limit).map((video) => <VideoPlayer key={video.slug} video={video} />)}</div>;
      } else if (type === "introduction") {
        failed = data.introduction === null;
        if (data.introduction) content = <ContentBody body={data.introduction.body} />;
      } else if (type === "achievements") {
        failed = data.achievements === null;
        if (data.achievements?.length) content = <ul>{data.achievements.slice(0, limit).map((row) =>
          <li className="my-2" key={row.id}><strong>{row.title}</strong><p>{row.text}</p></li>)}</ul>;
      } else if (type === "submit") {
        content = <Link href="/submit" className={buttonClass()}>समाचार भेजें</Link>;
      }
      if (!content && !failed && !stories.length && block.fallback === "hide") return null;
      return <section key={index}>
        {index > 0 && <Divider />}
        <SectionTitle
          href={sectionLinks[type]}
          linkLabel="सभी देखें">{title}</SectionTitle>
        {content}
        {failed && <ContentState failed />}
        {!content && !failed && !stories.length && <ContentState />}
        {stories.length > 0 && !["lead", "latest", "picks", "topic"].includes(type) && <StoryList articles={stories} level={3} />}
      </section>;
    })}
  </div>;
}
