import type { Metadata } from "next";
import { PublicHome } from "@/components/azt/public-home";
import { loadHomeData } from "@/lib/home-data";
import { newBlock } from "@/lib/home-blocks";
import { loadSite } from "@/lib/site-api";
import { publicMetadata } from "@/lib/public-metadata";
import { publicationBrand } from "@/lib/publication";
import { mediaUrl } from "@/lib/site-content";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await loadSite();
  const { alternates, openGraph } = await publicMetadata("/", seo?.title, seo?.description, seo?.picture ? mediaUrl(seo.picture) : undefined);
  return { alternates, openGraph };
}

const defaultBlocks = [
  newBlock("lead", { fallback: "latest" }),
  newBlock("issue", { title: "This Month's Paper", limit: 1 }),
  newBlock("topic", { title: "Community", limit: 7, fallback: "hide" }),
  newBlock("topic", { title: "Delhi and Janakpuri", feed: "regions", limit: 4, fallback: "hide" }),
  newBlock("gallery", { title: "Photos", limit: 8, fallback: "hide" }),
  newBlock("events", { title: "Events", limit: 3, fallback: "hide" }),
  newBlock("videos", { limit: 1, fallback: "hide" }),
  newBlock("latest", { limit: 6, fallback: "hide" }),
  newBlock("introduction"),
  newBlock("achievements", { limit: 3, fallback: "hide" }),
  newBlock("archive", { limit: 7, fallback: "hide" }),
  newBlock("submit"),
];

export default async function HomePage() {
  const { home, menus, publication, homeIsDefault, asOf = 0 } = await loadSite();
  const brand = publicationBrand(publication);
  const editorial = !!home && !homeIsDefault;
  const blocks = (editorial ? home.blocks : defaultBlocks)
    .filter((block) => !block.hidden && (!block.expiresAt || +new Date(block.expiresAt) > asOf));
  const circles = home?.stories;
  const data = await loadHomeData(blocks, circles);
  return <>
    <h1 className="sr-only">{brand.name}</h1>
    <PublicHome blocks={blocks} circles={circles} data={data} now={asOf} groups={menus?.groups} editorial={editorial} reader
      name={brand.name} description={brand.description} />
  </>;
}
