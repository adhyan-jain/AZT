import { ContentPage, ContentState, Picture } from "@/components/azt/site-content";
import { loadSiteList } from "@/lib/site-api";
import { formatDate } from "@/lib/issues";
import type { Timeline } from "@/lib/site-content";

export const metadata = { title: "हमारी उपलब्धियाँ" };
export default async function AchievementsPage() {
  const entries = await loadSiteList<Timeline>("/timeline");
  return <ContentPage title="हमारी उपलब्धियाँ">
    {entries?.length ? <ol className="max-w-3xl space-y-6 border-l border-border-dark pl-6">{entries.map((entry) => <li key={entry.id}>
      <time dateTime={entry.date} className="font-bold text-gold-ink">{entry.date.length === 4 ? entry.date : formatDate(entry.date)}</time>
      <h2 className="font-heading text-headline-story">{entry.title}</h2>
      <p className="my-2 whitespace-pre-line">{entry.text}</p>
      {entry.picture && <Picture picture={entry.picture} />}
    </li>)}</ol> : <ContentState failed={!entries} text="अभी कोई उपलब्धि प्रकाशित नहीं हुई है।" />}
  </ContentPage>;
}
