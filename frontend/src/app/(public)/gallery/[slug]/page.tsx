import { notFound, unstable_rethrow } from "next/navigation";
import { ContentPage, ContentState, GalleryCards, Picture } from "@/components/azt/site-content";
import { errorStatus } from "@/lib/api";
import { pathPart, readSite } from "@/lib/site-api";
import { publicMetadata } from "@/lib/metadata";
import type { Collection, Gallery, GalleryCard } from "@/lib/site-content";

async function get<T>(path: string) {
  try {
    return await readSite<T>(path);
  } catch (error) {
    unstable_rethrow(error);
    return errorStatus(error) === 404 ? undefined : null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const key = pathPart((await params).slug);
  const gallery = await get<Gallery>(`/galleries/${key}`);
  if (gallery) return publicMetadata(`/gallery/${key}`, gallery.title, undefined, gallery.cover?.url);
  const group = gallery === undefined ? await get<Collection>(`/collections/${key}`) : null;
  return group?.type === "GALLERY" ? publicMetadata(`/gallery/${key}`, group.label, group.intro)
    : { title: "Photo Gallery", robots: { index: false } };
}

export default async function GalleryPage({ params }: { params: Promise<{ slug: string }> }) {
  const key = pathPart((await params).slug);
  const gallery = await get<Gallery>(`/galleries/${key}`);
  if (gallery) return <ContentPage title={gallery.title}>
    {gallery.items.length ? <ul className="grid gap-6 sm:grid-cols-2">
      {gallery.items.map((photo) => <li key={photo.url}><Picture picture={photo} /></li>)}
    </ul> : <ContentState text="अभी कोई तस्वीर उपलब्ध नहीं है।" />}
  </ContentPage>;
  const group = gallery === undefined ? await get<Collection>(`/collections/${key}`) : null;
  if (group === undefined || (group && group.type !== "GALLERY")) notFound();
  if (!group) return <ContentPage title="Photo Gallery"><ContentState failed /></ContentPage>;
  const galleries = await get<GalleryCard[]>(`/galleries?collection=${key}`);
  return <ContentPage title={group.label}>
    {group.intro && <p className="mb-4 whitespace-pre-line">{group.intro}</p>}
    {galleries?.length ? <GalleryCards galleries={galleries} /> : <ContentState failed={galleries === null} text={group.emptyText || "अभी कोई तस्वीर प्रकाशित नहीं हुई है।"} />}
  </ContentPage>;
}
