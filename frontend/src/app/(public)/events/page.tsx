import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Breadcrumb, SectionTitle, TextLink } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { CalendarEventList } from "@/components/events/event-list";
import { buttonClass } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { eventTaxonomy, publicEvents } from "@/lib/events-api";

export function generateMetadata() {
  return publicMetadata("/events", "Events");
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const value = (key: string) => typeof query[key] === "string" ? query[key] : undefined;
  const time = value("time") === "past" ? "past" : "upcoming";
  const kind = value("kind");
  const filters = new URLSearchParams({ time });
  if (kind === "EVENT" || kind === "COMPETITION") filters.set("kind", kind);
  for (const key of ["region", "community"]) {
    const selected = value(key);
    if (selected && selected.length <= 120) filters.set(key, selected);
  }
  const page = Number(value("page"));
  if (Number.isInteger(page) && page > 1 && page <= 100_000) filters.set("page", String(page));
  const [result, communities, regions] = await Promise.all([
    publicEvents(filters).catch((error) => { unstable_rethrow(error); return null; }),
    eventTaxonomy("communities").catch((error) => { unstable_rethrow(error); return null; }),
    eventTaxonomy("regions").catch((error) => { unstable_rethrow(error); return null; }),
  ]);

  const href = (key: string, value: string) => {
    const next = new URLSearchParams(filters);
    if (key === "time") next.delete("page");
    next.set(key, value);
    return `/events?${next}`;
  };

  return (
    <div className="page-wrap public-page space-y-5">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Events" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-headline-story">Events and Contests</h1>
        <TextLink href="/events/entry">View your registration</TextLink>
      </div>
      <nav aria-label="Event time" className="public-pills">
        <Link aria-current={time === "upcoming" ? "page" : undefined} className={buttonClass(time === "upcoming" ? "dark" : "secondary")} href={href("time", "upcoming")}>Upcoming</Link>
        <Link aria-current={time === "past" ? "page" : undefined} className={buttonClass(time === "past" ? "dark" : "secondary")} href={href("time", "past")}>Past</Link>
      </nav>
      <form action="/events" className="public-filter grid items-end gap-3 border-y border-border py-3 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="time" value={time} />
        <label className="grid gap-1 font-semibold">Type
          <select className={controlClass} name="kind" defaultValue={filters.get("kind") ?? ""}>
            <option value="">All</option><option value="EVENT">Event</option><option value="COMPETITION">Competition</option>
          </select>
        </label>
        {([["community", "Community", communities], ["region", "Region", regions]] as const).map(([name, label, options]) => (
          <label key={name} className="grid gap-1 font-semibold">{label}
            <select className={controlClass} name={name} defaultValue={filters.get(name) ?? ""}>
              <option value="">All</option>
              {filters.get(name) && !options?.data.some(({ slug }) => slug === filters.get(name)) && (
                <option value={filters.get(name)!}>{filters.get(name)}</option>
              )}
              {options?.data.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
        ))}
        <button className={buttonClass("secondary")}>Apply</button>
      </form>
      {(!communities || !regions) && <LoadError message="Some filters could not be loaded." />}
      {!result ? <LoadError message="Could not load events right now." /> : (
        <section>
          <SectionTitle>{time === "upcoming" ? "Upcoming Events" : "Past Events"}</SectionTitle>
          {result.data.length ? <CalendarEventList events={result.data} /> : <EmptyState title="No events found" />}
          <nav aria-label="Event pages" className="mt-4 flex gap-2">
            {result.page > 1 && <Link className={buttonClass("secondary")} href={href("page", String(result.page - 1))}>Previous page</Link>}
            {result.page * result.limit < result.total && <Link className={buttonClass("secondary")} href={href("page", String(result.page + 1))}>Next page</Link>}
          </nav>
        </section>
      )}
    </div>
  );
}
