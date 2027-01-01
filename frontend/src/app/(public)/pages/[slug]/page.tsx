import type { Metadata } from "next";
import { ContentBody, ContentPage, ContentState } from "@/components/azt/site-content";
import { loadSite, loadSitePage } from "@/lib/site-api";
import { publicMetadata } from "@/lib/public-metadata";
import { mediaUrl } from "@/lib/site-content";

const titles: Record<string, string> = { about: "About Us", privacy: "Privacy Policy", "correction-policy": "Correction Policy", "publication-details": "Publication Details" };
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [page, site] = await Promise.all([loadSitePage(slug), loadSite()]);
  if (!page) return { title: titles[slug] ?? "Page", robots: { index: false } };
  const title = page.seo.title || page.title;
  const description = page.seo.description || site.seo?.description;
  const image = page.seo.picture || site.seo?.picture;
  return publicMetadata(page.slug === "about" ? "/about" : `/pages/${encodeURIComponent(page.slug)}`,
    title, description, image ? mediaUrl(image) : undefined);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const [page, site] = await Promise.all([loadSitePage(slug), slug === "publication-details" ? loadSite() : null]);
  const publication = site?.publication;
  return <ContentPage title={page?.title || publication?.title || titles[slug] || "Page"}>
    {page ? <ContentBody body={page.body} /> : publication
      ? <><p className="mb-4">{publication.description}</p><ContentBody body={publication.details} /></>
      : <ContentState failed={page === null} />}
  </ContentPage>;
}
