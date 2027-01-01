import { publicMetadata } from "@/lib/public-metadata";
import { ContentPage, ContentState } from "@/components/azt/site-content";
import { AboutTabs } from "@/components/azt/public-sections";
import { TeamCards } from "@/components/azt/team-cards";
import { loadSiteList } from "@/lib/site-api";
import type { Team } from "@/lib/site-content";

export function generateMetadata() {
  return publicMetadata("/team", "Our Team");
}

export default async function TeamPage() {
  const members = await loadSiteList<Team>("/team");
  return <ContentPage title="Our Team">
    <AboutTabs active="/team" />
    {members?.length ? <TeamCards members={members} /> : <ContentState failed={members === null} />}
  </ContentPage>;
}
