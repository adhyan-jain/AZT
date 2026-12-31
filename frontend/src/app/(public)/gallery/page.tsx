import { publicMetadata } from "@/lib/metadata";
import Link from "next/link";
import { ContentPage, ContentState, GalleryCards } from "@/components/azt/site-content";
import { loadSiteList } from "@/lib/site-api";
import type { Collection, GalleryCard } from "@/lib/site-content";

export const metadata = publicMetadata("/gallery", "Photo Gallery");

export default async function GalleriesPage() {
  const [galleries, collections] = await Promise.all([
    loadSiteList<GalleryCard>("/galleries"), loadSiteList<Collection>("/collections"),
  ]);
  const groups = collections?.filter((row) => row.type === "GALLERY" && row.slug !== "photo-gallery");
  return <ContentPage title="Photo Gallery">
    {!!groups?.length && <ul className="mb-4 flex flex-wrap gap-x-6">
      {groups.map(({ slug, label }) => <li key={slug}><Link className="inline-flex min-h-11 items-center underline" href={`/gallery/${slug}`}>{label}</Link></li>)}
    </ul>}
    {galleries?.length ? <GalleryCards galleries={galleries} /> : <ContentState failed={!galleries} text="अभी कोई तस्वीर प्रकाशित नहीं हुई है।" />}
  </ContentPage>;
}
