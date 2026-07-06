import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import EditionCard from "@/components/EditionCard";
import { mockEditions, mockArticles, mockRegions } from "@/lib/mock-data";
import { directoryPdfs } from "@/lib/site-data";

export default function HomePage() {
  const latestEdition = mockEditions[0];
  const recentArticles = [...mockArticles]
    .filter((article) => article.isPublished)
    .sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 8);
  const featuredArticle = recentArticles[0];
  const sideArticles = recentArticles.slice(1, 4);
  const communityArticles = mockArticles.filter(
    (article) => article.communities && article.communities.length > 0,
  );
  const localityArticles = mockArticles.filter(
    (article) => article.regions && article.regions.length > 0,
  );
  const currentEditions = mockEditions.slice(0, 3);

  return (
    <>
      <div className="ticker-bar">
        <div className="max-w-6xl mx-auto px-4 flex items-center gap-3">
          <span className="bg-white text-newspaper-red px-2 py-0.5 text-xs font-bold shrink-0">
            Latest
          </span>
          <p className="truncate">
            {latestEdition.title} का नया Digital Paper जारी हो चुका है — अभी पढ़ें.
          </p>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-5 sm:py-6 space-y-6 sm:space-y-8">
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 lg:gap-5">
          <div className="xl:col-span-3 order-2 xl:order-1">
            <div className="bg-white border border-border p-4 h-full">
              <div className="flex items-center justify-between mb-3">
                <h2 className="section-title text-base sm:text-lg mb-0">
                  Latest Digital Paper
                </h2>
                <Link
                  href="/newspapers"
                  className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
                >
                  Open
                </Link>
              </div>
              <EditionCard edition={latestEdition} variant="large" />
            </div>
          </div>

          <div className="xl:col-span-6 order-1 xl:order-2">
            <div className="bg-white border border-border p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="section-title text-base sm:text-lg mb-0">
                  Top Story
                </h2>
                <Link
                  href="/articles"
                  className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
                >
                  Recent News
                </Link>
              </div>
              {featuredArticle && (
                <ArticleCard article={featuredArticle} variant="featured" />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                {sideArticles.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>
            </div>
          </div>

          <aside className="xl:col-span-3 order-3">
            <div className="bg-white border border-border p-4 h-full">
              <div className="flex items-center justify-between mb-3">
                <h2 className="section-title text-base mb-0">Quick Reads</h2>
                <span className="text-xs text-muted">Dense coverage</span>
              </div>
              <div className="space-y-1">
                {recentArticles.slice(4).map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    variant="compact"
                  />
                ))}
              </div>
            </div>
          </aside>
        </section>

        <section className="bg-white border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="section-title text-base sm:text-lg mb-0">
              Communities
            </h2>
            <Link
              href="/communities"
              className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
            >
              More
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {mockArticles
              .filter(
                (article) =>
                  article.communities && article.communities.length > 0,
              )
              .flatMap((article) => article.communities ?? [])
              .slice(0, 8)
              .map((community) => (
                <span
                  key={community.id}
                  className="rounded-full border border-border bg-cream px-3 py-1 text-sm font-medium"
                >
                  {community.name}
                </span>
              ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
            {communityArticles.slice(0, 4).map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                variant="compact"
              />
            ))}
          </div>
        </section>

        <section className="bg-white border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="section-title text-base sm:text-lg mb-0">
              Localities
            </h2>
            <Link
              href="/localities"
              className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
            >
              More
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {mockRegions.map((region) => (
              <span
                key={region.id}
                className="px-3 py-1 rounded-full bg-charcoal text-white text-sm"
              >
                {region.name}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {localityArticles.slice(0, 4).map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                variant="compact"
              />
            ))}
          </div>
        </section>

        <section className="bg-white border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="section-title text-base sm:text-lg mb-0">
              Recent News
            </h2>
            <Link
              href="/articles"
              className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
            >
              All News
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {recentArticles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        </section>

        <section className="bg-white border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="section-title text-base sm:text-lg mb-0">
              Latest Digital Paper Issues
            </h2>
            <Link
              href="/newspapers"
              className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
            >
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {currentEditions.map((edition) => (
              <EditionCard key={edition.id} edition={edition} variant="large" />
            ))}
          </div>
        </section>

        <section className="bg-white border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="section-title text-base sm:text-lg mb-0">
              Directories
            </h2>
            <Link
              href="/directory"
              className="text-xs sm:text-sm text-newspaper-red font-semibold hover:underline"
            >
              View directory
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {directoryPdfs.map((dir) => (
              <div
                key={dir.id}
                className="bg-white border border-border p-4 flex flex-col h-full"
              >
                <h3 className="font-semibold text-sm text-charcoal">
                  {dir.title}
                </h3>
                <p className="text-xs text-muted mt-1">{dir.subtitle}</p>
                <p className="text-xs text-muted mt-2">
                  Published:{" "}
                  {new Date(dir.publishedAt).toLocaleDateString("en-GB")}
                </p>
                <div className="mt-3">
                  <a
                    href={dir.pdfUrl}
                    className="inline-block bg-charcoal text-white text-center py-1.5 px-3 text-sm font-semibold hover:bg-newspaper-red transition-colors rounded"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Download PDF
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
