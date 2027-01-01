import { loadAllArticles } from "@/lib/content";
import { canonicalUrl, storyPath } from "@/lib/metadata";
import { loadPublicationBrand } from "@/lib/site-api";
import { syndicationUnavailable, xml, xmlText } from "@/lib/syndication";

export async function GET() {
  const articles = await loadAllArticles({ order: "published", recent: "true" }, 1000);
  if (!articles) return syndicationUnavailable();
  const brand = await loadPublicationBrand();
  const items = articles.flatMap(({ slug, title, firstPublishedAt, isPublished }) =>
    !isPublished || !firstPublishedAt ? [] : [`<url><loc>${xmlText(canonicalUrl(storyPath(slug)))}</loc><news:news>
      <news:publication><news:name>${xmlText(brand.name)}</news:name><news:language>hi</news:language></news:publication>
      <news:publication_date>${xmlText(firstPublishedAt)}</news:publication_date><news:title>${xmlText(title)}</news:title>
    </news:news></url>`]);
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${items.join("")}</urlset>`);
}
