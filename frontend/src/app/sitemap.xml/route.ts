import { canonicalUrl } from "@/lib/metadata";
import { xml, xmlText } from "@/lib/syndication";

export function GET() {
  const maps = ["/site-sitemap.xml", "/news-sitemap.xml"];
  return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${maps.map((path) =>
    `<sitemap><loc>${xmlText(canonicalUrl(path))}</loc></sitemap>`).join("")}</sitemapindex>`);
}
