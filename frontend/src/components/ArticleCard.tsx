import Link from "next/link";
import { Article } from "@/types";
import { getImageUrl } from "@/lib/api";

interface ArticleCardProps {
  article: Article;
  variant?: "default" | "featured" | "compact";
}

export default function ArticleCard({
  article,
  variant = "default",
}: ArticleCardProps) {
  const dateStr = new Date(article.createdAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const authorLabel = article.author ? `By ${article.author}` : null;

  if (variant === "featured") {
    return (
      <Link
        href={`/articles/${article.slug}`}
        className="block group"
        id={`article-featured-${article.id}`}
      >
        <article className="bg-white border border-border card-hover overflow-hidden h-full">
          {/* Featured image */}
          <div className="aspect-[4/3] max-h-[340px] bg-cream-dark relative overflow-hidden">
            {article.featuredImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={getImageUrl(article.featuredImage)}
                alt={article.title}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-muted">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-12 h-12 opacity-30"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1}
                    d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
                  />
                </svg>
              </div>
            )}
            {article.edition && (
              <span className="gold-badge absolute top-3 left-3">
                {article.edition.title}
              </span>
            )}
          </div>
          <div className="p-4">
            <h3 className="font-heading text-lg sm:text-xl font-bold text-charcoal leading-snug group-hover:text-newspaper-red transition-colors">
              {article.title}
            </h3>
            <p className="text-sm text-muted mt-2 line-clamp-3">
              {article.excerpt}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-xs text-muted">
              <time dateTime={article.createdAt}>{dateStr}</time>
              {authorLabel && (
                <>
                  <span>•</span>
                  <span>{authorLabel}</span>
                </>
              )}
              {article.regions && article.regions.length > 0 && (
                <>
                  <span>•</span>
                  <span>{article.regions[0].name}</span>
                </>
              )}
            </div>
          </div>
        </article>
      </Link>
    );
  }

  if (variant === "compact") {
    return (
      <Link
        href={`/articles/${article.slug}`}
        className="block group"
        id={`article-compact-${article.id}`}
      >
        <article className="flex gap-3 py-3 border-b border-border last:border-b-0 min-w-0">
          {/* Small thumbnail */}
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-cream-dark flex-shrink-0 flex items-center justify-center overflow-hidden">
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
                className="w-6 h-6 text-muted opacity-30"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1}
                  d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
                />
              </svg>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="font-semibold text-sm text-charcoal leading-snug group-hover:text-newspaper-red transition-colors line-clamp-2">
              {article.title}
            </h4>
            <div className="text-xs text-muted mt-1 space-y-0.5">
              <time className="block" dateTime={article.createdAt}>
                {dateStr}
              </time>
              {authorLabel && <p className="line-clamp-1">{authorLabel}</p>}
            </div>
          </div>
        </article>
      </Link>
    );
  }

  // Default variant
  return (
    <Link
      href={`/articles/${article.slug}`}
      className="block group h-full"
      id={`article-card-${article.id}`}
    >
      <article className="bg-white border border-border card-hover overflow-hidden h-full flex flex-col">
        {/* Image */}
        <div className="aspect-[4/3] bg-cream-dark relative flex items-center justify-center max-h-[260px] overflow-hidden">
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
              className="w-10 h-10 text-muted opacity-30"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
              />
            </svg>
          )}
        </div>
        <div className="p-3 flex-1 flex flex-col">
          <h3 className="font-heading text-sm sm:text-base font-bold text-charcoal leading-snug group-hover:text-newspaper-red transition-colors line-clamp-2">
            {article.title}
          </h3>
          <p className="text-xs text-muted mt-1.5 line-clamp-2">
            {article.excerpt}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 text-xs text-muted">
            <time dateTime={article.createdAt}>{dateStr}</time>
            {authorLabel && (
              <>
                <span>•</span>
                <span className="line-clamp-1">{authorLabel}</span>
              </>
            )}
            {article.regions && article.regions.length > 0 && (
              <>
                <span>•</span>
                <span>{article.regions[0].name}</span>
              </>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}
