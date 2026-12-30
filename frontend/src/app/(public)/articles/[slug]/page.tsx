import type { Metadata } from "next";
import { Newspaper } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb, SectionTitle } from "@/components/azt/heading";
import { StoryList, storyKicker } from "@/components/azt/story-item";
import TextSizer from "@/components/azt/text-sizer";
import { buttonClass } from "@/components/ui/button";
import { fetchArticle, fetchArticles, getImageUrl } from "@/lib/api";
import { loadArticles } from "@/lib/content";
import { formatDate, issueRange } from "@/lib/issues";
import { correction, site } from "@/lib/nav";
import { articleHtml } from "@/lib/sanitize";
import { Article } from "@/types";
import ShareActions from "./ShareActions";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const { data: article } = await fetchArticle(slug).catch(() => ({ data: null }));
  if (!article) return { title: "खबर नहीं मिली" };

  return {
    title: article.title,
    description: article.excerpt,
    alternates: { canonical: `/articles/${article.slug}` },
    openGraph: {
      title: article.title,
      description: article.excerpt,
      type: "article",
      publishedTime: article.createdAt,
      modifiedTime: article.updatedAt,
      locale: "hi_IN",
      siteName: site.name,
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description: article.excerpt,
    },
  };
}

export async function generateStaticParams() {
  const { data: articles } = await fetchArticles({ limit: 200 }).catch(() => ({ data: [] }));
  return (articles ?? []).map((article: { slug: string }) => ({
    slug: article.slug,
  }));
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const { data: article } = (await fetchArticle(slug).catch(() => ({
    data: null,
  }))) as { data: Article | null };

  if (!article) {
    notFound();
  }

  const printHref =
    article.edition && `/digital-paper/${article.edition.slug}${article.pdfPageNumber ? `?page=${article.pdfPageNumber}` : ""}`;
  const shared = (a: Article) =>
    a.regions?.some((r) => article.regions?.some((x) => x.id === r.id)) ||
    a.communities?.some((c) => article.communities?.some((x) => x.id === c.id));
  const related = ((await loadArticles()) ?? []).filter((a) => a.isPublished && a.id !== article.id && shared(a)).slice(0, 4);
  const kicker = storyKicker(article);
  const updated = formatDate(article.updatedAt) !== formatDate(article.createdAt);

  // JSON-LD structured data for SEO
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.createdAt,
    dateModified: article.updatedAt,
    publisher: { "@type": "Organization", name: site.name },
    inLanguage: "hi",
  };

  return (
    <div className="page-wrap py-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Breadcrumb
        items={[
          { label: "मुखपृष्ठ", href: "/" },
          { label: "ताजा खबरें", href: "/articles" },
          { label: kicker ?? "खबर" },
        ]}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,42.5rem)_1fr]">
        <article className="min-w-0 break-words">
          <header>
            <h1 className="font-heading text-headline-story md:text-headline-lead">{article.title}</h1>
            {article.excerpt && <p className="mt-2 text-deck text-charcoal-light">{article.excerpt}</p>}
            <p className="mt-3 text-meta">
              {article.author && <span className="mr-3 font-semibold">{article.author}</span>}
              <time dateTime={article.createdAt}>{formatDate(article.createdAt)}</time>
              {updated && <span className="ml-3 text-muted">बदलाव: {formatDate(article.updatedAt)}</span>}
            </p>
            {article.edition && (
              <p className="text-meta text-muted">
                {issueRange(article.edition)}
                {article.pdfPageNumber ? `, छपा: पृष्ठ ${article.pdfPageNumber}` : ""}
              </p>
            )}
          </header>

          <div className="my-4 flex flex-wrap items-center gap-3 border-y border-border-dark py-2">
            <TextSizer />
            <ShareActions title={article.title} url={`${site.url}/articles/${article.slug}`} />
            {printHref && (
              <Link href={printHref} className={buttonClass("secondary")}>
                <Newspaper aria-hidden className="size-5" />
                छपा पन्ना
              </Link>
            )}
          </div>

          {article.featuredImage && (
            // eslint-disable-next-line @next/next/no-img-element -- storage host is deployment config
            <img src={getImageUrl(article.featuredImage)} alt="" width={1360} height={765} className="mb-4 aspect-video w-full bg-cream-dark object-cover" />
          )}

          <div className="article-content" dangerouslySetInnerHTML={{ __html: articleHtml(article.content ?? "") }} />

          <p className="mt-6 border-t border-border-dark pt-2">
            इस खबर में कोई गलती दिखी?{" "}
            <Link href={correction.href} className="inline-flex min-h-11 items-center font-semibold text-newspaper-red underline underline-offset-4">
              {correction.label}
            </Link>
          </p>
        </article>

        <aside className="flex flex-col gap-8 lg:border-l lg:border-border-dark lg:pl-8">
          {printHref && (
            <section>
              <SectionTitle>छपे अख़बार में</SectionTitle>
              <Link href={printHref} className="flex min-h-11 items-center gap-2 font-semibold text-newspaper-red underline underline-offset-4">
                <Newspaper aria-hidden className="size-5" />
                छपे पन्ने पर देखें
              </Link>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <SectionTitle>इसी विषय से</SectionTitle>
              <StoryList articles={related} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
