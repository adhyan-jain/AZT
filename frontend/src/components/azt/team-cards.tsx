import { Picture } from "./site-content";
import type { Team } from "@/lib/site-content";

export function TeamCards({ members, level = 2 }: { members: Team[]; level?: 2 | 3 }) {
  const Heading = `h${level}` as const;
  return <ul className="public-team-grid">
    {members.map((member) => <li key={member.id}>
      {member.photo && <div className="public-team-photo"><Picture picture={member.photo} /></div>}
      <Heading className="mt-2 text-headline-story font-bold">{member.name}</Heading>
      <p className="font-semibold text-muted">{member.role}</p>
      {(member.from || member.to) && <p className="text-meta">{[member.from, member.to].filter(Boolean).join(" – ")}</p>}
      <p className="whitespace-pre-line">{member.bio}</p>
    </li>)}
  </ul>;
}
