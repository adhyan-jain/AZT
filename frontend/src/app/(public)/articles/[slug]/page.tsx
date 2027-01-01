import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Clock, Newspaper } from "lucide-react";
import Link from "next/link";
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import Highlight from "@/components/azt/highlight";
import { readHighlights, resultHref } from "@/lib/search-highlight";
import { PublicSectionTitle } from "@/components/azt/public-sections";
import { EmptyState, Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { ReadingProgress } from "@/components/azt/reading-progress";
import { ReaderImage } from "@/components/azt/reader-image";
import { StoryGallery } from "@/components/azt/story-gallery";
import { StoryCard, StoryGrid, storyKicker } from "@/components/azt/story-item";
import TextSizer from "@/components/azt/text-sizer";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchArticle, getImageUrl } from "@/lib/api";
import { canonicalUrl, jsonLdText, storyPath } from "@/lib/metadata";
import { publicMetadata } from "@/lib/public-metadata";
import { loadArticles } from "@/lib/content";
import { formatDate, issueRange } from "@/lib/issues";
import { correction } from "@/lib/nav";
import { loadSite } from "@/lib/site-api";
import { publicationBrand } from "@/lib/publication";
import { mediaUrl } from "@/lib/site-content";
import { articleHtml, liftPhotos } from "@/lib/sanitize";
import { articleFollowups, readingMinutes } from "@/lib/reader-stories";
import { moreStories, withdrawnText, withdrawnTitle } from "@/lib/withdrawn-story";
import { Article } from "@/types";
import AnalyticsView from "@/components/azt/analytics-view";
import ShareActions from "./ShareActions";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ highlight?: string; paper?: string }>;
}

async function loadArticle(slug: string): Promise<Article | "withdrawn" | "missing" | "failed"> {
  try {
    return (await fetchArticle(slug)).data ?? "missing";
  } catch (err) {
    unstable_rethrow(err);
    const status = errorStatus(err);
    return status === 410 ? "withdrawn" : status === 404 ? "missing" : "failed";
  }
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const [article, { seo }] = await Promise.all([loadArticle(slug), loadSite()]);
  // Nothing about a withdrawn story goes into the page head.
  if (article === "withdrawn") return { title: withdrawnTitle, robots: { index: false, follow: false }, openGraph: null, twitter: null };
  if (typeof article === "string") return { title: "Story not found", robots: { index: false } };

  const picture = article.shareImage ?? (seo?.picture ? mediaUrl(seo.picture) : undefined);
  const metadata = await publicMetadata(storyPath(article.id), article.title, article.excerpt, picture);
  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph, type: "article",
      publishedTime: article.firstPublishedAt ?? undefined,
      modifiedTime: article.releasedAt ?? undefined,
    },
    twitter: {
      card: picture ? "summary_large_image" : "summary",
      images: picture ? [picture] : undefined,
      title: article.title,
      description: metadata.description,
    },
  };
}

export default async function ArticlePage({ params, searchParams }: ArticlePageProps) {
  const { slug } = await params;
  const [article, { seo, publication }] = await Promise.all([loadArticle(slug), loadSite()]);

  if (article === "missing") notFound();
  if (article === "failed") {
    return (
      <div className="page-wrap py-10">
        <LoadError message="Could not load this story right now." />
      </div>
    );
  }
  if (article === "withdrawn") {
    return (
      <div className="page-wrap py-10">
        <EmptyState as="h1" title={withdrawnTitle} text={withdrawnText}>
          <Link href="/articles" className={buttonClass()}>
            {moreStories}
          </Link>
        </EmptyState>
      </div>
    );
  }

  const query = await searchParams;
  const highlights = readHighlights(query.highlight);
  if (String(article.id) !== slug) permanentRedirect(resultHref(storyPath(article.id), highlights));
  const canOpenPrint = article.edition?.printAvailable !== false;
  const returnToPaper = canOpenPrint && typeof query.paper === "string" && query.paper.startsWith("/digital-paper/") && !query.paper.includes("\\")
    ? query.paper : undefined;
  const linked = article.pages?.[0];
  const printHref = linked
    ? `/digital-paper/${linked.editionSlug}?page=${linked.pageNumber}`
    : canOpenPrint && article.edition && `/digital-paper/${article.edition.slug}${article.pdfPageNumber ? `?page=${article.pdfPageNumber}` : ""}`;
  const candidates = await loadArticles();
  const { next, related } = articleFollowups(article, candidates ?? []);
  const clean = articleHtml(article.content ?? "", highlights);
  const lead = article.featuredImage ? [{ src: getImageUrl(article.featuredImage), alt: article.imageAlt ?? "" }] : [];
  const lifted = liftPhotos(clean);
  // Two or more photos become one gallery; a lone photo stays where the editor put it.
  const photos = lead.length + lifted.photos.length > 1 ? [...lead, ...lifted.photos] : [];
  const html = photos.length ? lifted.html : clean;
  const minutes = readingMinutes(html);
  const share = { storyId: Number(article.id), title: article.title, shareText: seo?.shareText, url: canonicalUrl(storyPath(article.id)) };
  const kicker = storyKicker(article);
  const modified = article.releasedAt ?? article.updatedAt;
  const updated = formatDate(modified) !== formatDate(article.createdAt);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    url: canonicalUrl(storyPath(article.id)),
    mainEntityOfPage: canonicalUrl(storyPath(article.id)),
    datePublished: article.firstPublishedAt ?? undefined,
    dateModified: article.releasedAt ?? undefined,
    author: article.author ? { name: article.author } : undefined,
    image: article.shareImage ? canonicalUrl(article.shareImage) : undefined,
    publisher: { "@type": "Organization", name: publicationBrand(publication).name },
    inLanguage: "hi",
  };

  return (
    <div className="page-wrap public-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
      <article className="public-story">
        <ReadingProgress />
        <header>
          <Link href="/articles" className="public-back" lang="en">
            <ArrowLeft aria-hidden size={18} /> Latest News
          </Link>
          {kicker && <p className="my-2 font-semibold text-muted">{kicker}</p>}
          <h1><Highlight text={article.title} terms={highlights} /></h1>
          {article.excerpt && <p className="public-intro"><Highlight text={article.excerpt} terms={highlights} /></p>}
        </header>

        {(photos.length > 0 || article.featuredImage) && (
          <figure className="public-story-banner">
            {photos.length > 0 ? <StoryGallery photos={photos} /> : <div className="public-story-banner-media">
              <ReaderImage src={getImageUrl(article.featuredImage!)} alt={article.imageAlt ?? ""} width={1360} height={765} fetchPriority="high" />
            </div>}
            {(article.imageCaption || article.imageCredit) && <figcaption className="mt-2 text-meta text-muted">
              {article.imageCaption && <span className="block">{article.imageCaption}</span>}
              {article.imageCredit && <span className="block">Photo: {article.imageCredit}</span>}
            </figcaption>}
          </figure>
        )}

        <div className="public-story-text">
          <p className="text-muted">
            {article.author && <span className="mr-3 font-semibold"><Highlight text={article.author} terms={highlights} /></span>}
            <time dateTime={article.createdAt}>{formatDate(article.createdAt)}</time>
            {updated && !article.correctionNote && <span className="ml-3">Updated: {formatDate(modified)}</span>}
          </p>
          {linked ? <p className="text-meta text-muted">{linked.editionTitle}, Print: page {linked.pageNumber}</p>
            : article.edition && <p className="text-meta text-muted">
              {issueRange(article.edition)}
              {article.pdfPageNumber ? `, Print: page ${article.pdfPageNumber}` : ""}
            </p>}

          {article.correctionNote && <div className="mt-3">
            <Notice tone="info">
              Correction on <time dateTime={modified}>{formatDate(modified)}</time>: {article.correctionNote}
            </Notice>
          </div>}

          <div className="my-4 flex flex-wrap items-center gap-3">
            {minutes > 0 && <p className="inline-flex items-center gap-2 text-meta font-semibold text-muted">
              <Clock className="size-4 shrink-0" aria-hidden /> About {minutes.toLocaleString("en-IN")} min read
            </p>}
            <TextSizer />
            <ShareActions {...share} compact />
            <AnalyticsView storyId={Number(article.id)} />
          </div>
          <div className="article-content" dangerouslySetInnerHTML={{ __html: html }} />

          {!!article.subjects?.length && <nav aria-label="Topics in this story" className="mt-4 flex flex-wrap gap-2">
            {article.subjects.map((subject) => <Link key={subject.path} href={subject.path} className={buttonClass("secondary")}>{subject.name}</Link>)}
          </nav>}
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <ShareActions {...share} />
            {(returnToPaper || printHref) && (
              <Link href={returnToPaper || printHref || "/archive"} className={buttonClass("secondary")}>
                <Newspaper aria-hidden className="size-5" />
                {returnToPaper ? "Back to page" : "Print page"}
              </Link>
            )}
            <Link href={`${correction.href}?article=${article.id}`} className="public-button public-button-outline">
              Report an error
            </Link>
          </div>
        </div>
      </article>

      <div className="public-story-followups">
        <section className="public-next-story">
          <h2 lang="en">Next Story <ArrowRight aria-hidden /></h2>
          {next ? <StoryCard article={next} deck />
            : candidates === null ? <LoadError message="Could not load the next story right now." />
              : <p>No next story available yet.</p>}
        </section>
        {related.length > 0 && <section className="public-section">
          <PublicSectionTitle title="Related News" />
          <StoryGrid articles={related} />
        </section>}
      </div>
    </div>
  );
}
