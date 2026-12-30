import type { MetadataRoute } from "next";
import { loadAllArticles, loadEditions } from "@/lib/content";
import { site, topics } from "@/lib/nav";
import { topicStories } from "@/lib/sections";

export const dynamic = "force-dynamic";

/** Fixed public pages plus published content. Empty topic pages are left out. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, editions] = await Promise.all([loadAllArticles(), loadEditions()]);
  const published = (articles ?? []).filter((a) => a.isPublished);
  const page = (path: string, lastModified?: string) => ({ url: `${site.url}${path}`, lastModified });

  return [
    ...["", "/articles", "/archive", "/about", "/directory", "/newspapers"].map((p) => page(p)),
    ...topics.filter((t) => topicStories(t, published).length).map((t) => page(t.href)),
    ...published.map((a) => page(`/articles/${a.slug}`, a.updatedAt)),
    ...(editions ?? []).map((e) => page(`/digital-paper/${e.slug}`)),
  ];
}
