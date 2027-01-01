import { CalendarEventList } from "@/components/events/event-list";
import { Notice } from "./messages";
import { ContentState, GalleryCards } from "./site-content";
import { LoadError } from "./retry";
import { resolveHomeContent, type HomeData } from "@/lib/home-content";
import { CommunityStories, DelhiPanels, TopStories } from "./home-interactions";
import { StoriesViewer } from "./stories-viewer";
import { StoryGrid, storyCardData } from "./story-item";
import { AboutBand, PaperBand, PhotoRun, PublicSectionTitle, SendBand, TimelineCards } from "./public-sections";
import IssueCover from "./issue-cover";
import VideoPlayer from "./video-player";
import { navGroups, type NavGroup } from "@/lib/nav";
import { resolveStoryCircles, type StoryCircle } from "@/lib/reader-stories";
import type { HomeBlock } from "@/lib/home-blocks";
import type { Article } from "@/types";

function communityOptions(stories: Article[], groups: NavGroup[]) {
  const taxa = new Map(stories.flatMap((story) => story.communities ?? []).map((row) => [row.slug, row]));
  const defaults = navGroups.flatMap((group) => group.items);
  const options = groups.flatMap((group) => group.items).flatMap((item) => {
    const slug = item.href.split("/").at(-1);
    const original = defaults.find((row) => row.href === item.href);
    const taxon = (slug && taxa.get(slug)) || [...taxa.values()].find((row) => row.name === (item.tag ?? original?.tag));
    return taxon ? [{ label: item.label, value: taxon.slug }] : [];
  });
  return [...new Map(options.map((item) => [item.value, item])).values()];
}

function HomeSection({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return <section className="page-wrap public-section"><PublicSectionTitle title={title} href={href} />{children}</section>;
}

export function PublicHome({ blocks, circles = [], data, now, groups = navGroups, editorial = false, name, description, reader = false, previewContainer }: {
  blocks: HomeBlock[]; data: HomeData; now: number; groups?: NavGroup[]; editorial?: boolean; name?: string; description?: string; reader?: boolean;
  circles?: StoryCircle[]; previewContainer?: HTMLElement;
}) {
  const resolved = resolveHomeContent(blocks, data, now, editorial);
  const latestVideo = data.videos?.[0];
  const viewerGroups = resolveStoryCircles(circles, data.pins ?? [])
    .map(({ label, cover, stories }) => ({
      label, cover,
      stories: stories.map(({ id, slug, title, excerpt, featuredImage, imageAlt }) => ({
        id: String(id), slug, title, excerpt, featuredImage: featuredImage || cover, imageAlt: featuredImage ? imageAlt : null,
      })),
    }));
  return <div className={reader ? "public-home public-home-reader" : "public-home"}>
    {viewerGroups.length > 0 && <StoriesViewer groups={viewerGroups} container={previewContainer} />}
    {data.circlesFailed && <div className="page-wrap">
      {previewContainer ? <Notice tone="error">Some stories couldn’t load. Open the preview again.</Notice>
        : <LoadError message="Some stories could not load." />}
    </div>}
    {resolved.map(({ block, stories }, index) => {
      const { type, title, limit } = block;
      const cards = stories.map(storyCardData);
      const storyFailure = data.articles === null || (!!block.collectionSlug && data.topics?.[block.collectionSlug] === null);
      let content: React.ReactNode;
      switch (type) {
        case "lead":
          content = cards.length ? <TopStories key={cards.map((story) => story.id).join(",")} stories={cards} title={title} reader={reader} />
            : <HomeSection title={title}><ContentState failed={storyFailure} empty="No news published yet" /></HomeSection>;
          break;
        case "issue":
          if (!data.issue && block.fallback === "hide" && data.issue !== null) return null;
          content = <PaperBand title={title} edition={data.issue} editions={editorial ? undefined : data.archive} late={data.late} failed={data.issue === null} />;
          break;
        case "topic":
          if (!cards.length && !editorial && !storyFailure) return null;
          content = <HomeSection title={title} href={block.collectionSlug ? `/topics/${encodeURIComponent(block.collectionSlug)}` : block.feed === "regions" ? "/localities" : "/communities"}>
            {cards.length ? block.feed === "regions" ? <DelhiPanels stories={cards} reader={reader} />
              : <CommunityStories stories={cards} options={communityOptions(stories, groups)} reader={reader} />
              : <ContentState failed={storyFailure} />}
          </HomeSection>;
          break;
        case "latest":
        case "picks":
          if (!cards.length && !editorial && !storyFailure) return null;
          content = <HomeSection title={title} href="/articles">
            {cards.length ? <StoryGrid articles={stories} /> : <ContentState failed={storyFailure} />}
          </HomeSection>;
          break;
        case "archive":
          if (!editorial && data.archive !== null) return null;
          content = data.archive?.length ? <HomeSection title={title} href="/archive">
            <ul className="public-issue-grid">{data.archive.slice(0, limit).map((edition) => <li key={edition.id}><IssueCover edition={edition} name={name} caption /></li>)}</ul>
          </HomeSection> : undefined;
          break;
        case "gallery": {
          const galleries = data.gallery?.slice(0, limit);
          if (!editorial && !galleries?.length && data.gallery !== null) return null;
          content = galleries?.length ? galleries.every((row) => row.cover)
            ? <PhotoRun galleries={galleries} title={title} />
            : <HomeSection title={title} href="/gallery"><GalleryCards galleries={galleries} masonry /></HomeSection> : undefined;
          break;
        }
        case "events":
          if (!editorial && !data.events?.length && !latestVideo && data.events !== null) return null;
          content = <section className={`page-wrap public-section ${!editorial && latestVideo && data.events?.length ? "public-two-column" : ""}`}>
            {(editorial || data.events?.length || data.events === null) && <div>
              <PublicSectionTitle title={title} href="/events" label="All Events" />
              {data.events?.length ? <CalendarEventList events={data.events.slice(0, limit)} />
                : <ContentState failed={data.events === null} text="No events announced yet." />}
            </div>}
            {!editorial && latestVideo && <div><PublicSectionTitle title="Videos" href="/videos" /><VideoPlayer video={latestVideo} feature level={3} /></div>}
          </section>;
          if (editorial && !data.events?.length && data.events !== null && block.fallback === "hide") return null;
          break;
        case "videos":
          if (!editorial && data.videos !== null) return null;
          content = data.videos?.length ? <HomeSection title={title} href="/videos">
            <div className="grid gap-6 sm:grid-cols-2">{data.videos.slice(0, limit).map((video) => <VideoPlayer key={video.slug} video={video} feature level={3} />)}</div>
          </HomeSection> : undefined;
          break;
        case "introduction":
          if (editorial && !data.introduction) break;
          content = <AboutBand title={title} page={data.introduction} entries={editorial ? undefined : data.achievements?.slice(0, 3)} description={description}>
            {data.introduction === null && <ContentState failed />}
          </AboutBand>;
          break;
        case "achievements":
          if (!editorial && data.achievements !== null) return null;
          content = data.achievements?.length ? <HomeSection title={title} href="/achievements">
            <TimelineCards entries={data.achievements.slice(0, limit)} />
          </HomeSection> : undefined;
          break;
        case "submit":
          content = <SendBand title={title} />;
          break;
      }

      if (editorial && cards.length && !["lead", "latest", "picks", "topic"].includes(type)) {
        content = content ? <>{content}<div className="page-wrap mt-6"><StoryGrid articles={stories} /></div></>
          : <HomeSection title={title}><StoryGrid articles={stories} /></HomeSection>;
      }
      if (!content) {
        const failed = (type === "archive" && data.archive === null) || (type === "gallery" && data.gallery === null) ||
          (type === "videos" && data.videos === null) || (type === "introduction" && data.introduction === null) ||
          (type === "achievements" && data.achievements === null);
        if (!failed && block.fallback === "hide") return null;
        content = <HomeSection title={title}><ContentState failed={failed} /></HomeSection>;
      }
      return <div key={`${type}-${index}`}>{content}</div>;
    })}
  </div>;
}
