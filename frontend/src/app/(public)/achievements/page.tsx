import { publicMetadata } from "@/lib/public-metadata";
import { AboutTabs } from "@/components/azt/public-sections";
import { ContentPage, ContentState, Picture } from "@/components/azt/site-content";
import { loadSiteList } from "@/lib/site-api";
import { formatDate } from "@/lib/issues";
import type { Timeline } from "@/lib/site-content";

export function generateMetadata() {
  return publicMetadata("/achievements", "Our Achievements");
}

export default async function AchievementsPage() {
  const entries = await loadSiteList<Timeline>("/timeline");
  const years = new Map<string, Timeline[]>();
  for (const entry of entries ?? []) {
    const year = entry.date.slice(0, 4);
    const group = years.get(year) ?? [];
    group.push(entry);
    years.set(year, group);
  }
  return <ContentPage title="Our Achievements">
    <AboutTabs active="/achievements" />
    {years.size ? <div className="public-timeline">
      {[...years].map(([year, group]) => <section className="public-timeline-year" key={year}>
        <h2>{year}</h2>
        <ol className="public-timeline-entries">
          {group.map((entry) => <li key={entry.id} id={`milestone-${entry.id}`}>
            {entry.picture && <div className="mb-4"><Picture picture={entry.picture} /></div>}
            {entry.date.length !== 4 && <time dateTime={entry.date} className="font-bold text-newspaper-red">{formatDate(entry.date)}</time>}
            <h3>{entry.title}</h3>
            <p className="my-2 max-w-prose whitespace-pre-line">{entry.text}</p>
          </li>)}
        </ol>
      </section>)}
    </div> : <ContentState failed={entries === null} text="No achievements published yet." />}
  </ContentPage>;
}
