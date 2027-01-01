import type { Metadata } from "next";
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import { Breadcrumb } from "@/components/azt/heading";
import { ContentPage, ContentState } from "@/components/azt/site-content";
import { errorStatus } from "@/lib/api";
import { pathPart, readSite } from "@/lib/site-api";
import type { Collection } from "@/lib/site-content";
import { EmptyState } from "@/components/azt/messages";
import { StoryGrid } from "@/components/azt/story-item";
import { loadAllArticles } from "@/lib/content";
import { topicStories } from "@/lib/sections";
import { buttonClass } from "@/components/ui/button";
import { issueLinks, topics } from "@/lib/nav";
import Link from "next/link";
import { publicMetadata } from "@/lib/public-metadata";

type Props = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const topic = await readSite<Collection>(`/collections/${pathPart(slug)}`);
    return publicMetadata(`/topics/${encodeURIComponent(topic.slug)}`, topic.label, topic.intro);
  } catch (error) {
    unstable_rethrow(error);
    return { title: "Topic", robots: { index: false } };
  }
}

export default async function TopicPage({ params }: Props) {
  const { slug } = await params;
  const legacy: Record<string, string> = { "photo-gallery": "/gallery", "video-gallery": "/videos", uplabdhiyan: "/achievements" };
  if (Object.hasOwn(legacy, slug)) permanentRedirect(legacy[slug]);
  let topic: Collection;
  try {
    topic = await readSite<Collection>(`/collections/${pathPart(slug)}`);
  } catch (error) {
    unstable_rethrow(error);
    if (errorStatus(error) === 404) notFound();
    return <ContentPage title={topics.find((row) => row.slug === slug)?.label ?? "Topic"}><ContentState failed /></ContentPage>;
  }
  if (topic.type === "GALLERY") permanentRedirect(`/gallery/${topic.slug}`);
  const articles = await loadAllArticles();
  const fields = ["categories", "communities", "regions", "tags"] as const;
  const stories = topic.version === 1 && !fields.some((field) => topic[field].length) && topics.some((row) => row.slug === slug)
    ? topicStories(topics.find((row) => row.slug === slug)!, articles ?? [])
    : (articles ?? []).filter((article) => article.isPublished && fields.some((field) => article[field]?.some(
        (value) => topic[field].some((tag) => String(tag.id) === String(value.id)),
      )));

  return (
    <div className="page-wrap public-page">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: topic.label }]} />
      <h1 className="mb-4 font-heading text-headline-lead">{topic.label}</h1>
      {topic.intro && <p className="public-intro whitespace-pre-line">{topic.intro}</p>}
      {!articles ? <ContentState failed /> : stories.length ? (
        <StoryGrid articles={stories} level={2} featured />
      ) : (
      <EmptyState title="Nothing published here yet" text={topic.emptyText || "This topic page is being prepared."}>
        <Link href="/articles" className={buttonClass("primary")}>
          Latest News
        </Link>
        <Link href={issueLinks.current.href} className={buttonClass("secondary")}>
          {issueLinks.current.label}
        </Link>
      </EmptyState>
      )}
    </div>
  );
}
