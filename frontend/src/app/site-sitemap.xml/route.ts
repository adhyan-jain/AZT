import { loadAllArticles, loadEditions } from "@/lib/content";
import { hasDigitalCopy } from "@/lib/issues";
import { canonicalUrl, issuePath, storyPath } from "@/lib/metadata";
import { loadSiteList } from "@/lib/site-api";
import type { Collection, GalleryCard } from "@/lib/site-content";
import { syndicationUnavailable, xml, xmlText } from "@/lib/syndication";

export async function GET() {
  const [articles, editions, collections, galleries] = await Promise.all([
    loadAllArticles(), loadEditions(), loadSiteList<Collection>("/collections"), loadSiteList<GalleryCard>("/galleries"),
  ]);
  if (!articles || !editions || !collections || !galleries) return syndicationUnavailable();
  const legacy = new Set(["photo-gallery", "video-gallery", "uplabdhiyan"]);
  const pages = new Set([
    ...["/", "/articles", "/archive", "/about", "/directory", "/events", "/gallery", "/videos", "/subjects", "/team", "/achievements", "/contact", "/submit", "/correction"],
    ...collections.flatMap(({ slug, type }) => type === "GALLERY" ? [`/gallery/${encodeURIComponent(slug)}`]
      : !legacy.has(slug) ? [`/topics/${encodeURIComponent(slug)}`] : []),
    ...galleries.map(({ slug }) => `/gallery/${encodeURIComponent(slug)}`),
    ...articles.filter(({ isPublished }) => isPublished).map(({ slug }) => storyPath(slug)),
    ...editions.filter(hasDigitalCopy).map(({ slug }) => issuePath(slug)),
  ]);
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from(pages, (path) =>
    `<url><loc>${xmlText(canonicalUrl(path))}</loc></url>`).join("")}</urlset>`);
}
