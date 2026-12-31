import type { Metadata } from "next";
import { site } from "./nav";

export const canonicalUrl = (path: string) => new URL(path, site.url).href;
export const storyPath = (slug: string) => `/articles/${encodeURIComponent(slug)}`;
export const issuePath = (slug: string) => `/digital-paper/${encodeURIComponent(slug)}`;

export function publicMetadata(path: string, title = site.name, description?: string | null, image?: string | null): Metadata {
  const url = canonicalUrl(path);
  const summary = description || site.description;
  return {
    title, description: summary, alternates: { canonical: url, types: { "application/rss+xml": "/rss.xml" } },
    openGraph: { title, description: summary, url, locale: "hi_IN", siteName: site.name, images: image ? [canonicalUrl(image)] : undefined },
  };
}

export const jsonLdText = (data: Record<string, unknown>) => JSON.stringify(data).replace(/</g, "\\u003c");
