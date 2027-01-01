import { fetchArticles } from "@/lib/api";
import { canonicalUrl, storyPath } from "@/lib/metadata";
import { loadPublicationBrand } from "@/lib/site-api";
import { syndicationUnavailable, xml, xmlText } from "@/lib/syndication";
import type { Article } from "@/types";

export async function GET() {
  const brand = await loadPublicationBrand();
  let articles: Article[];
  try {
    articles = (await fetchArticles({ order: "published", limit: 50 })).data;
  } catch {
    return syndicationUnavailable();
  }
  const items = articles.filter(({ isPublished }) => isPublished).map(({ id, slug, title, excerpt, firstPublishedAt }) =>
    `<item><title>${xmlText(title)}</title><link>${xmlText(canonicalUrl(storyPath(slug)))}</link>
      <guid isPermaLink="false">${xmlText(canonicalUrl(`/#story-${id}`))}</guid>
      ${excerpt ? `<description>${xmlText(excerpt)}</description>` : ""}
      ${firstPublishedAt ? `<pubDate>${new Date(firstPublishedAt).toUTCString()}</pubDate>` : ""}</item>`);
  return xml(`<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
    <title>${xmlText(brand.name)}</title><link>${xmlText(canonicalUrl("/"))}</link>
    <description>${xmlText(brand.description)}</description><language>hi-IN</language>
    <atom:link href="${xmlText(canonicalUrl("/rss.xml"))}" rel="self" type="application/rss+xml"/>
    ${items.join("")}</channel></rss>`, "application/rss+xml");
}
