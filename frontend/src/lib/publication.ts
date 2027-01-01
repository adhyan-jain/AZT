import { site } from "./nav.ts";
import type { SiteContent } from "./site-content";

export type PublicationBrand = Pick<typeof site, "name" | "description" | "tagline">;

export function publicationBrand(publication?: SiteContent["publication"]): PublicationBrand {
  return {
    name: publication?.title || site.name,
    description: publication?.description || site.description,
    tagline: publication?.tagline || site.tagline,
  };
}
