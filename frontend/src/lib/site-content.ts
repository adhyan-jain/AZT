import type { HomeBlock } from "./home-blocks";
import type { NavGroup } from "./nav";
import type { StoryCircle } from "./reader-stories";

export type MediaPicture = { url: string; caption: string; credit: string; alt: string; focalX: number; focalY: number };
export type Seo = { title: string; description: string; shareText: string; picture: string | null };
export type SiteContent = {
  asOf?: number;
  homeIsDefault?: boolean;
  home?: { blocks: HomeBlock[]; stories?: StoryCircle[] };
  menus?: { groups: NavGroup[] };
  footer?: { description: string; groups: NavGroup[] };
  social?: { links: { label: string; href: string }[] };
  notice?: { text: string; start: string | null; end: string | null } | null;
  seo?: Seo;
  publication?: { title: string; description: string; details: string; tagline?: string };
};
export type StaticPage = { slug: string; title: string; body: string; seo: Seo };
export type Taxonomy = { id: string | number; name: string; slug: string };
export type Collection = {
  slug: string; label: string; type: "TOPIC" | "KRANTIKARI" | "GALLERY"; intro: string;
  order: number; hidden: boolean; version: number; emptyText: string;
  categories: Taxonomy[]; communities: Taxonomy[]; regions: Taxonomy[]; tags: Taxonomy[];
};
export type GalleryCard = { slug: string; title: string; collectionSlug: string | null; cover: MediaPicture | null };
export type Gallery = GalleryCard & { items: MediaPicture[] };
export type Video = { slug: string; title: string; youtubeId: string | null; source: string | null; poster: MediaPicture | null; subtitles: string | null };
export type Timeline = { id: number; date: string; title: string; text: string; picture: MediaPicture | null };
export type Team = { id: number; name: string; role: string; from: string | null; to: string | null; bio: string; photo: MediaPicture | null };

export const emptySeo: Seo = { title: "", description: "", shareText: "", picture: null };
export const mediaUrl = (picture: string) => `/api/media/${picture}`;
