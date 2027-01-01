import type { Metadata } from "next";
import { canonicalUrl } from "./metadata";
import { loadPublicationBrand } from "./site-api";

export async function publicMetadata(path: string, title?: string, description?: string | null, image?: string | null): Promise<Metadata> {
  const brand = await loadPublicationBrand();
  const name = title || brand.name;
  const url = canonicalUrl(path);
  const summary = description || brand.description;
  return {
    title: name, description: summary, alternates: { canonical: url, types: { "application/rss+xml": "/rss.xml" } },
    openGraph: { title: name, description: summary, url, locale: "en_IN", siteName: brand.name, images: image ? [canonicalUrl(image)] : undefined },
  };
}
