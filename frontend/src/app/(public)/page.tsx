import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { HomeBlocks } from "@/components/azt/home-blocks";
import { loadHomeData } from "@/lib/home-data";
import { loadSite } from "@/lib/site-api";
import { EventList } from "@/components/events/event-list";
import { publicEvents } from "@/lib/events-api";
import { Divider, SectionTitle, TextLink } from "@/components/azt/heading";
import IssueCover from "@/components/azt/issue-cover";
import { EmptyState, Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import StoryItem, { StoryList } from "@/components/azt/story-item";
import LeadingActions from "@/components/shell/leading-actions";
import { buttonClass } from "@/components/ui/button";
import { loadArticles, loadCurrentIssue } from "@/lib/content";
import { formatDate, issueRange, lastDay } from "@/lib/issues";
import { publicMetadata } from "@/lib/metadata";
import { navGroups, site, submitNews } from "@/lib/nav";
import { mediaUrl } from "@/lib/site-content";
import type { Article } from "@/types";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await loadSite();
  const { alternates, openGraph } = publicMetadata("/", seo?.title || site.name, seo?.description, seo?.picture ? mediaUrl(seo.picture) : undefined);
  return { alternates, openGraph };
}

/** Stories for one community/locality block, with that group's topic links as a rail. */
function TopicSection({ title, articles, groups }: { title: string; articles: Article[]; groups: typeof navGroups }) {
  const links = groups.find((g) => g.label === title)?.items ?? [];
  const [feature, ...rest] = articles;
  return (
    <>
      <Divider />
      <section aria-label={title} className="grid gap-6 lg:grid-cols-[11rem_1fr] lg:gap-8">
        <div>
          <SectionTitle>{title}</SectionTitle>
          <ul className="flex flex-wrap gap-x-4 lg:block">
            {links.map((l) => (
              <li key={l.href} className="lg:border-b lg:border-border">
                <Link href={l.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {feature ? (
          <div className="grid gap-6 md:grid-cols-[3fr_2fr] lg:border-l lg:border-border-dark lg:pl-8">
            <StoryItem article={feature} variant="medium" image deck />
            <div className="md:border-l md:border-border md:pl-6">
              <StoryList articles={rest.slice(0, 3)} />
            </div>
          </div>
        ) : (
          <p className="text-muted lg:border-l lg:border-border-dark lg:pl-8">इस विषय में अभी कोई खबर नहीं।</p>
        )}
      </section>
    </>
  );
}

export default async function HomePage() {
  const { home, menus, homeIsDefault, asOf = 0 } = await loadSite();
  if (home && !homeIsDefault) {
    const now = asOf;
    const blocks = home.blocks.filter((block) => !block.hidden && (!block.expiresAt || +new Date(block.expiresAt) > now));
    const data = await loadHomeData(blocks);
    return <div className="page-wrap py-6">
      <h1 className="sr-only">{site.name}</h1>
      <HomeBlocks blocks={blocks} data={data} now={now} />
    </div>;
  }
  const [issue, articles, upcoming] = await Promise.all([
    loadCurrentIssue(), loadArticles(),
    publicEvents(new URLSearchParams({ time: "upcoming", limit: "3" }))
      .catch((error) => { unstable_rethrow(error); return null; }),
  ]);
  const published = (articles ?? [])
    .filter((a) => a.isPublished)
    .sort((a, b) => Number(b.isHighlighted) - Number(a.isHighlighted) || +new Date(b.createdAt) - +new Date(a.createdAt));
  const [lead, second, third, ...others] = published;
  const latest = others.slice(0, 5);
  const seen = new Set([lead, second, third, ...latest].filter(Boolean).map((article) => article.id));
  const feeds = [{ title: "Community", field: "communities" }, { title: "Delhi", field: "regions" }] as const;
  function selectTopic(field: typeof feeds[number]["field"]) {
    const tagged = published.filter((article) => article[field]?.length);
    const fresh = tagged.filter((article) => !seen.has(article.id));
    const selected = (fresh.length ? fresh : tagged).slice(0, 4);
    for (const article of selected) seen.add(article.id);
    return selected;
  }

  const detail = issue
    ? `${issue.late ? "नवीनतम उपलब्ध अंक: " : ""}${issueRange(issue.edition)}`
    : issue === undefined
      ? "पहला अंक अभी जोड़ा जाना है"
      : undefined;

  return (
    <>
      <h1 className="sr-only">
        {site.name}: {site.description}
      </h1>
      <div className="page-wrap !px-0">
        <LeadingActions href={issue ? `/digital-paper/${issue.edition.slug}` : undefined} detail={detail} />
      </div>

      <div className="page-wrap py-6">
        {(issue === null || !articles) && (
          <div className="mb-6">
            <LoadError message="कुछ सामग्री लोड नहीं हो सकी। थोड़ी देर में फिर देखें।" />
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[15rem_1fr_17rem]">
          {issue && (
            <aside aria-label="Current issue" className="order-2 grid grid-cols-[6rem_1fr] content-start gap-x-4 border-y border-border-dark py-4 lg:order-none lg:block lg:border-y-0 lg:py-0 lg:border-r lg:border-border-dark lg:pr-6">
              <IssueCover edition={issue.edition} badge={issue.late ? "नवीनतम उपलब्ध अंक" : "वर्तमान माह"} className="row-span-3" />
              <p className="font-heading lg:mt-3 lg:font-heading text-headline-list">{issueRange(issue.edition)}</p>
              <TextLink href={`/digital-paper/${issue.edition.slug}`}>अख़बार खोलें</TextLink>
              {issue.late && (
                <Notice tone="warning">
                  नया अंक अभी अपलोड नहीं हुआ है। आख़िरी उपलब्ध अंक {formatDate(lastDay(issue.edition), { month: "long", year: "numeric" })} तक का है।
                </Notice>
              )}
            </aside>
          )}

          <div className={issue ? "order-1 min-w-0 lg:order-none" : "order-1 min-w-0 lg:order-none lg:col-span-2"}>
            {lead ? (
              <>
                <StoryItem article={lead} variant="lead" level={2} />
                {second && (
                  <div className="mt-4 grid gap-4 border-t border-border-dark pt-4 sm:grid-cols-2">
                    <StoryItem article={second} />
                    {third && (
                      <div className="sm:border-l sm:border-border sm:pl-4">
                        <StoryItem article={third} />
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              articles && (
                <EmptyState title="अभी कोई खबर प्रकाशित नहीं हुई है" text="प्रकाशित होते ही खबरें यहाँ दिखेंगी।">
                  <Link href={submitNews.href} className={buttonClass()}>
                    {submitNews.label}
                  </Link>
                </EmptyState>
              )
            )}
          </div>

          {latest.length > 0 && (
            <section aria-label="Latest News" className="order-3 lg:order-none lg:border-l lg:border-border-dark lg:pl-6">
              <SectionTitle>Latest News</SectionTitle>
              <StoryList articles={latest} />
              <TextLink href="/articles">All news</TextLink>
            </section>
          )}
        </div>

        {published.length > 0 && (
          feeds.map(({ title, field }) => <TopicSection key={title} groups={menus?.groups ?? navGroups} title={title} articles={selectTopic(field)} />)
        )}

        {!!upcoming?.data.length && (
          <>
            <Divider />
            <section aria-label="Upcoming Events">
              <SectionTitle href="/events" linkLabel="All events">Upcoming Events</SectionTitle>
              <EventList events={upcoming.data} />
            </section>
          </>
        )}

        <Divider />
        <div className="grid gap-8 md:grid-cols-3">
          {["Special", "Lifestyle", "Library"].map((label) => (
            <section key={label} className="border-t-2 border-charcoal pt-3">
              <h2 className="font-heading text-section">{label}</h2>
              <ul>
                {(menus?.groups ?? navGroups)
                  .find((g) => g.label === label)
                  ?.items.map((i) => (
                    <li key={i.href} className="border-b border-border">
                      <Link href={i.href} className="flex min-h-11 items-center underline-offset-4 hover:underline">
                        {i.label}
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border-y-2 border-charcoal py-4">
          <p className="font-heading text-headline-story">अपने समाज या मोहल्ले की खबर भेजना चाहते हैं?</p>
          <Link href={submitNews.href} className={buttonClass()}>
            {submitNews.label}
          </Link>
        </section>
      </div>
    </>
  );
}
