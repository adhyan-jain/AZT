import Link from "next/link";
import { getImageUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/issues";
import { storyPath } from "@/lib/metadata";
import type { Article } from "@/types";
import { ReaderImage } from "./reader-image";

const headline = {
  lead: "text-headline-story md:text-headline-lead",
  medium: "text-headline-story",
  list: "text-headline-list",
};

export function storyMeta(article: StoryCardData) {
  const date = formatDate(article.createdAt);
  return article.pdfPageNumber ? `${date} · Print page ${article.pdfPageNumber}` : date;
}

export const storyKicker = (article: StoryCardData) =>
  article.regions?.[0]?.name ?? article.communities?.[0]?.name ?? article.categories?.[0]?.name;

export default function StoryItem({
  article,
  variant = "list",
  image = variant === "lead",
  deck = variant === "lead",
  level = 3,
}: {
  article: Article;
  variant?: keyof typeof headline;
  image?: boolean;
  deck?: boolean;
  level?: 2 | 3;
}) {
  const Heading = `h${level}` as const;
  const kicker = storyKicker(article);
  return (
    <article className="group relative min-w-0 break-words">
      {image && article.featuredImage && (
        // eslint-disable-next-line @next/next/no-img-element -- storage host is deployment config
        <img
          src={getImageUrl(article.featuredImage)}
          alt=""
          width={1200}
          height={460}
          loading={variant === "lead" ? "eager" : "lazy"}
          className="mb-3 aspect-[563/216] w-full bg-cream-dark object-cover"
        />
      )}
      {kicker && <p className="text-meta font-bold text-newspaper-red">{kicker}</p>}
      <Heading className={cn("font-heading", headline[variant])}>
        <Link href={storyPath(article.id)} className="underline-offset-4 after:absolute after:inset-0 group-hover:underline">
          {article.title}
        </Link>
      </Heading>
      {deck && article.excerpt && <p className="mt-1 text-deck text-charcoal-light">{article.excerpt}</p>}
      <p className="mt-1 text-meta text-muted">{storyMeta(article)}</p>
    </article>
  );
}

export function StoryList({ articles, level }: { articles: Article[]; level?: 2 | 3 }) {
  return (
    <ul className="divide-y divide-border">
      {articles.map((a) => (
        <li key={a.id} className="py-3">
          <StoryItem article={a} level={level} />
        </li>
      ))}
    </ul>
  );
}

export type StoryCardData = Pick<Article, "id" | "slug" | "title" | "excerpt" | "featuredImage" | "imageAlt" | "communities" | "regions" | "categories" | "createdAt" | "pdfPageNumber">;

export function storyCardData({ id, slug, title, excerpt, featuredImage, imageAlt, communities, regions, categories, createdAt, pdfPageNumber }: Article): StoryCardData {
  return { id, slug, title, excerpt, featuredImage, imageAlt, communities, regions, categories, createdAt, pdfPageNumber };
}

export function StoryCard({ article, deck, level = 3 }: { article: StoryCardData; deck?: boolean; level?: 2 | 3 }) {
  const Heading = `h${level}` as const;
  const kicker = storyKicker(article);
  return <Link href={storyPath(article.id)} className="public-card">
    {article.featuredImage && <div className="public-card-media">
      <ReaderImage src={getImageUrl(article.featuredImage)} alt={article.imageAlt ?? ""} width={600} height={400} loading="lazy" />
    </div>}
    <div>
      {kicker && <p className="text-meta font-bold text-newspaper-red">{kicker}</p>}
      <Heading>{article.title}</Heading>
      {(deck || !article.featuredImage) && article.excerpt && <p className="line-clamp-3 text-muted">{article.excerpt}</p>}
      <p className="text-meta text-muted">{storyMeta(article)}</p>
    </div>
  </Link>;
}

export function StoryGrid({ articles, featured = false, level }: { articles: Article[]; featured?: boolean; level?: 2 | 3 }) {
  return <ul className={cn("public-story-grid", featured && "public-grid-feature")}>
    {articles.map((article, index) => <li key={article.id}>
      <StoryCard article={article} deck={featured && index === 0} level={level} />
    </li>)}
  </ul>;
}
