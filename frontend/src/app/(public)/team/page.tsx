import { publicMetadata } from "@/lib/metadata";
import { ContentPage, ContentState, Picture } from "@/components/azt/site-content";
import { loadSiteList } from "@/lib/site-api";
import type { Team } from "@/lib/site-content";

export const metadata = publicMetadata("/team", "Our Team");
export default async function TeamPage() {
  const members = await loadSiteList<Team>("/team");
  return <ContentPage title="Our Team">
    {members?.length ? <ul className="grid gap-6 sm:grid-cols-2">{members.map((member) => <li key={member.id} className="border-b border-border pb-4">
      {member.photo && <Picture picture={member.photo} />}
      <h2 className="mt-2 font-heading text-headline-story">{member.name}</h2>
      <p>{member.role}</p>
      {(member.from || member.to) && <p className="text-meta">{[member.from, member.to].filter(Boolean).join(" – ")}</p>}
      <p className="whitespace-pre-line">{member.bio}</p>
    </li>)}</ul> : <ContentState failed={!members} />}
  </ContentPage>;
}
