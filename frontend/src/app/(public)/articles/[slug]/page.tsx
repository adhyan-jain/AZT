import type { Metadata } from "next";
import { Newspaper } from "lucide-react";
import Link from "next/link";
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import Highlight from "@/components/azt/highlight";
import { readHighlights, resultHref } from "@/lib/search-highlight";
import { Breadcrumb, SectionTitle } from "@/components/azt/heading";
import { EmptyState, Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { StoryList, storyKicker } from "@/components/azt/story-item";
import TextSizer from "@/components/azt/text-sizer";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchArticle, getImageUrl } from "@/lib/api";
import { canonicalUrl, jsonLdText, publicMetadata, storyPath } from "@/lib/metadata";
import { loadArticles } from "@/lib/content";
import { formatDate, issueRange } from "@/lib/issues";
import { correction, site } from "@/lib/nav";
import { loadSite } from "@/lib/site-api";
import { mediaUrl } from "@/lib/site-content";
import { articleHtml } from "@/lib/sanitize";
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
  if (typeof article === "string") return { title: "खबर नहीं मिली", robots: { index: false } };

  const picture = article.shareImage ?? (seo?.picture ? mediaUrl(seo.picture) : undefined);
  const metadata = publicMetadata(storyPath(article.slug), article.title, article.excerpt, picture);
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
      description: article.excerpt,
    },
  };
}

export default async function ArticlePage({ params, searchParams }: ArticlePageProps) {
  const { slug } = await params;
  const [article, { seo }] = await Promise.all([loadArticle(slug), loadSite()]);

  if (article === "missing") notFound();
  if (article === "failed") {
    return (
      <div className="page-wrap py-10">
        <LoadError message="यह खबर अभी नहीं खुल सकी।" />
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
  if (article.slug !== decodeURIComponent(slug)) permanentRedirect(resultHref(`/articles/${encodeURIComponent(article.slug)}`, highlights));
  const canOpenPrint = article.edition?.printAvailable !== false;
  const returnToPaper = canOpenPrint && typeof query.paper === "string" && query.paper.startsWith("/digital-paper/") && !query.paper.includes("\\")
    ? query.paper : undefined;
  const linked = article.pages?.[0];
  const printHref = linked
    ? `/digital-paper/${linked.editionSlug}?page=${linked.pageNumber}`
    : canOpenPrint && article.edition && `/digital-paper/${article.edition.slug}${article.pdfPageNumber ? `?page=${article.pdfPageNumber}` : ""}`;
  const shared = (a: Article) =>
    a.regions?.some((r) => article.regions?.some((x) => x.id === r.id)) ||
    a.communities?.some((c) => article.communities?.some((x) => x.id === c.id));
  const related = ((await loadArticles()) ?? []).filter((a) => a.isPublished && a.id !== article.id && shared(a)).slice(0, 4);
  const kicker = storyKicker(article);
  const modified = article.releasedAt ?? article.updatedAt;
  const updated = formatDate(modified) !== formatDate(article.createdAt);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    url: canonicalUrl(storyPath(article.slug)),
    mainEntityOfPage: canonicalUrl(storyPath(article.slug)),
    datePublished: article.firstPublishedAt ?? undefined,
    dateModified: article.releasedAt ?? undefined,
    author: article.author ? { name: article.author } : undefined,
    image: article.shareImage ? canonicalUrl(article.shareImage) : undefined,
    publisher: { "@type": "Organization", name: site.name },
    inLanguage: "hi",
  };

  return (
    <div className="page-wrap py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }}
      />
      <Breadcrumb
        items={[
          { label: "Home", href: "/" },
          { label: "Latest News", href: "/articles" },
          { label: kicker ?? "खबर" },
        ]}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,42.5rem)_1fr]">
        <article className="min-w-0 break-words">
          <header>
            <h1 className="font-heading text-headline-story md:text-headline-lead"><Highlight text={article.title} terms={highlights} /></h1>
            {article.excerpt && <p className="mt-2 text-deck text-charcoal-light"><Highlight text={article.excerpt} terms={highlights} /></p>}
            <p className="mt-3 text-meta">
              {article.author && <span className="mr-3 font-semibold"><Highlight text={article.author} terms={highlights} /></span>}
              <time dateTime={article.createdAt}>{formatDate(article.createdAt)}</time>
              {updated && !article.correctionNote && <span className="ml-3 text-muted">बदलाव: {formatDate(modified)}</span>}
            </p>
            {linked ? (
              <p className="text-meta text-muted">
                {linked.editionTitle}, छपा: पृष्ठ {linked.pageNumber}
              </p>
            ) : (
              article.edition && (
                <p className="text-meta text-muted">
                  {issueRange(article.edition)}
                  {article.pdfPageNumber ? `, छपा: पृष्ठ ${article.pdfPageNumber}` : ""}
                </p>
              )
            )}
          </header>

          {article.correctionNote && <div className="mt-3">
            <Notice tone="info">
              <time dateTime={modified}>{formatDate(modified)}</time> को सुधार: {article.correctionNote}
            </Notice>
          </div>}

          <div className="my-4 flex flex-wrap items-center gap-3 border-y border-border-dark py-2">
            <TextSizer />
            <AnalyticsView storyId={Number(article.id)} />
            <ShareActions storyId={Number(article.id)} title={article.title} shareText={seo?.shareText} url={`${site.url}/articles/${article.slug}`} />
            {(returnToPaper || printHref) && (
              <Link href={returnToPaper || printHref || "/archive"} className={buttonClass("secondary")}>
                <Newspaper aria-hidden className="size-5" />
                {returnToPaper ? "पन्ने पर लौटें" : "छपा पन्ना"}
              </Link>
            )}
          </div>

          {article.featuredImage && (
            <figure className="mb-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- storage host is deployment config */}
              <img src={getImageUrl(article.featuredImage)} alt={article.imageAlt ?? ""} width={1360} height={765} className="aspect-video w-full bg-cream-dark object-cover" />
              {(article.imageCaption || article.imageCredit) && <figcaption className="mt-1 text-meta text-muted">
                {article.imageCaption && <span className="block">{article.imageCaption}</span>}
                {article.imageCredit && <span className="block">तस्वीर: {article.imageCredit}</span>}
              </figcaption>}
            </figure>
          )}

          <div className="article-content" dangerouslySetInnerHTML={{ __html: articleHtml(article.content ?? "", highlights) }} />

          {!!article.subjects?.length && <nav aria-label="इस खबर के विषय" className="mt-4 flex flex-wrap gap-2">
            {article.subjects.map((subject) => <Link key={subject.path} href={subject.path} className={buttonClass("secondary")}>{subject.name}</Link>)}
          </nav>}
          <p className="mt-6 border-t border-border-dark pt-2">
            इस खबर में कोई गलती दिखी?{" "}
            <Link href={`${correction.href}?article=${encodeURIComponent(article.slug)}`} className="inline-flex min-h-11 items-center font-semibold text-newspaper-red underline underline-offset-4">
              गलती बताएँ
            </Link>
          </p>
        </article>

        <aside className="flex flex-col gap-8 lg:border-l lg:border-border-dark lg:pl-8">
          {printHref && (
            <section>
              <SectionTitle>In the Printed Paper</SectionTitle>
              <Link href={printHref} className="flex min-h-11 items-center gap-2 font-semibold text-newspaper-red underline underline-offset-4">
                <Newspaper aria-hidden className="size-5" />
                छपे पन्ने पर देखें
              </Link>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <SectionTitle>More on This Topic</SectionTitle>
              <StoryList articles={related} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
