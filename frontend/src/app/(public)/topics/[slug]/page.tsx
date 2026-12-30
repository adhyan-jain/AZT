import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { StoryList } from "@/components/azt/story-item";
import { loadArticles } from "@/lib/content";
import { topicStories } from "@/lib/sections";
import { buttonClass } from "@/components/ui/button";
import { issueLinks, topics } from "@/lib/nav";
import Link from "next/link";

type Props = { params: Promise<{ slug: string }> };

export const revalidate = 60;
export const dynamicParams = false;
export const generateStaticParams = () => topics.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const topic = topics.find((t) => t.slug === slug);
  return { title: topic?.label, alternates: { canonical: `/topics/${slug}` } };
}

export default async function TopicPage({ params }: Props) {
  const { slug } = await params;
  const topic = topics.find((t) => t.slug === slug);
  if (!topic) notFound();
  const stories = topicStories(topic, (await loadArticles()) ?? []);

  return (
    <div className="page-wrap py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: topic.label }]} />
      <h1 className="mb-4 font-heading text-headline-lead">{topic.label}</h1>
      {stories.length ? (
        <StoryList articles={stories} />
      ) : (
      <EmptyState title="यहाँ अभी कुछ प्रकाशित नहीं है" text={topic.emptyText ?? "इस विषय का पेज अभी तैयार हो रहा है।"}>
        <Link href="/articles" className={buttonClass("primary")}>
          ताजा खबरें
        </Link>
        <Link href={issueLinks.current.href} className={buttonClass("secondary")}>
          {issueLinks.current.label}
        </Link>
      </EmptyState>
      )}
    </div>
  );
}
