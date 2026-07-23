import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArticleCard from "@/components/ArticleCard";
import { mockArticles, mockCategories } from "@/lib/mock-data";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = mockCategories.find((item) => item.slug === slug);
  return {
    title: category ? category.name : "Category",
    description: category
      ? `News tagged under ${category.name}`
      : "Category not found",
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const category = mockCategories.find((item) => item.slug === slug);

  if (!category) {
    notFound();
  }

  const articles = mockArticles.filter((article) =>
    article.categories?.some((item) => item.slug === slug),
  );

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6">
      <nav className="text-sm text-muted">
        <Link href="/categories" className="hover:text-newspaper-red">
          Categories
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">{category.name}</span>
      </nav>

      <section>
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          {category.name}
        </h1>
        <p className="text-muted text-sm sm:text-base">
          {articles.length} article{articles.length === 1 ? "" : "s"} in this
          category.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>

      {articles.length === 0 && (
        <div className="text-center py-12 bg-cream border border-border rounded-lg">
          <p className="text-muted text-base sm:text-lg">
            No articles in this category yet.
          </p>
        </div>
      )}

      <div className="text-sm text-muted">
        <Link
          href="/articles"
          className="text-newspaper-red font-semibold hover:underline"
        >
          Recent News
        </Link>{" "}
        for more stories.
      </div>
    </div>
  );
}
