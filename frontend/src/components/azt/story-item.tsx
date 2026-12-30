import Link from "next/link";
import { getImageUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/issues";
import type { Article } from "@/types";

const headline = {
  lead: "text-headline-story md:text-headline-lead",
  medium: "text-headline-story",
  list: "text-headline-list",
};

export function storyMeta(article: Article) {
  const date = formatDate(article.createdAt);
  return article.pdfPageNumber ? `${date} · छपा: पृष्ठ ${article.pdfPageNumber}` : date;
}

export const storyKicker = (article: Article) =>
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
        <Link href={`/articles/${article.slug}`} className="underline-offset-4 after:absolute after:inset-0 group-hover:underline">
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
