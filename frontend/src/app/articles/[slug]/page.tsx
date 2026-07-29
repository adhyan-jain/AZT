import type { Metadata } from "next";
import Link from "next/link";
import { fetchArticle, fetchArticles, getImageUrl } from "@/lib/api";
import { notFound } from "next/navigation";
import { Article } from "@/types";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const { data: article } = await fetchArticle(slug).catch(() => ({ data: null }));
  if (!article) return { title: "Article not found" };

  return {
    title: article.title,
    description: article.excerpt,
    openGraph: {
      title: article.title,
      description: article.excerpt,
      type: "article",
      publishedTime: article.createdAt,
      modifiedTime: article.updatedAt,
      locale: "hi_IN",
      siteName: "All Zone Times",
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

  const dateStr = new Date(article.createdAt).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // JSON-LD structured data for SEO
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.createdAt,
    dateModified: article.updatedAt,
    publisher: {
      "@type": "Organization",
      name: "All Zone Times",
    },
    inLanguage: "hi",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <article className="max-w-4xl mx-auto px-4 py-6" id={`article-${article.id}`}>
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-newspaper-red">
            Home
          </Link>
          <span className="mx-2">›</span>
          <Link href="/articles" className="hover:text-newspaper-red">
            News
          </Link>
          <span className="mx-2">›</span>
          <span className="text-charcoal font-medium line-clamp-1 inline">
            {article.title}
          </span>
        </nav>

        {/* Article Header */}
        <header className="mb-6">
          <h1 className="font-heading text-2xl md:text-3xl lg:text-4xl font-bold text-charcoal leading-snug">
            {article.title}
          </h1>

          {/* Meta info */}
          <div className="flex flex-wrap items-center gap-3 mt-3 text-sm text-muted">
            <time dateTime={article.createdAt}>{dateStr}</time>

            {article.edition && (
              <>
                <span>|</span>
                <Link
                  href={
                    article.pdfPageNumber
                      ? `/digital-paper/${article.edition.slug}?page=${article.pdfPageNumber}`
                      : `/digital-paper/${article.edition.slug}`
                  }
                  className="text-newspaper-red font-medium hover:underline"
                >
                  {article.pdfPageNumber
                    ? `Read in Digital Paper — page ${article.pdfPageNumber}`
                    : `Edition: ${article.edition.title}`}
                </Link>
              </>
            )}

            {article.regions && article.regions.length > 0 && (
              <>
                <span>|</span>
                <div className="flex gap-1.5">
                  {article.regions.map((region) => (
                    <span
                      key={region.id}
                      className="bg-cream-dark px-2 py-0.5 text-xs font-medium"
                    >
                      {region.name}
                    </span>
                  ))}
                </div>
              </>
            )}

            {article.communities && article.communities.length > 0 && (
              <div className="flex gap-1.5">
                {article.communities.map((community) => (
                  <span
                    key={community.id}
                    className="gold-badge"
                  >
                    {community.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          <hr className="newspaper-divider-thin mt-4" />
        </header>

        {/* Featured Image */}
        <div className="aspect-[16/9] max-h-70 sm:max-h-100 lg:max-h-120 bg-cream-dark mb-6 flex items-center justify-center overflow-hidden">
          {article.featuredImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={getImageUrl(article.featuredImage)}
              alt={article.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-20 h-20 text-muted opacity-20"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
          )}
        </div>

        {/* Excerpt */}
        <p className="text-lg text-charcoal-light font-medium leading-relaxed mb-6 border-l-4 border-gold pl-4">
          {article.excerpt}
        </p>

        {/* Article Content */}
        <div
          className="article-content text-charcoal leading-loose"
          dangerouslySetInnerHTML={{ __html: article.content }}
        />

        <hr className="newspaper-divider my-8" />

        {/* View Original Newspaper Page Button */}
        {article.pdfPageNumber && article.edition && (
          <div className="bg-cream-dark border border-border p-5 text-center" id="view-original-page">
            <p className="text-sm text-muted mb-2">
              This news article was published on page {article.pdfPageNumber} of the original newspaper
            </p>
            <Link
              href={`/digital-paper/${article.edition.slug}?page=${article.pdfPageNumber}`}
              className="inline-flex items-center gap-2 bg-newspaper-red text-white px-6 py-3 font-semibold text-sm hover:bg-newspaper-red-dark transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
              View original newspaper page — Page {article.pdfPageNumber}
            </Link>
          </div>
        )}
      </article>
    </>
  );
}
