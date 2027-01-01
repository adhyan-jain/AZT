import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";
import { ContentPage, ContentState, GalleryCards } from "@/components/azt/site-content";
import { loadSiteList } from "@/lib/site-api";
import type { Collection, GalleryCard } from "@/lib/site-content";

export function generateMetadata() {
  return publicMetadata("/gallery", "Photo Gallery");
}

export default async function GalleriesPage() {
  const [galleries, collections] = await Promise.all([
    loadSiteList<GalleryCard>("/galleries"), loadSiteList<Collection>("/collections"),
  ]);
  const groups = collections?.filter((row) => row.type === "GALLERY" && row.slug !== "photo-gallery");
  return <ContentPage title="Photo Gallery">
    {!!groups?.length && <ul className="public-pills">
      {groups.map(({ slug, label }) => <li key={slug}><Link className="inline-flex min-h-11 items-center underline" href={`/gallery/${slug}`}>{label}</Link></li>)}
    </ul>}
    {galleries?.length ? <GalleryCards galleries={galleries} masonry /> : <ContentState failed={!galleries} text="No photos published yet." />}
  </ContentPage>;
}
