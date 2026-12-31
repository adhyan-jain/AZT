import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Breadcrumb, SectionTitle, TextLink } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { EventList } from "@/components/events/event-list";
import { buttonClass } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { eventTaxonomy, publicEvents } from "@/lib/events-api";

export const metadata: Metadata = { title: "कार्यक्रम", alternates: { canonical: "/events" } };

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
    <div className="page-wrap space-y-5 py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "कार्यक्रम" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-charcoal pb-2">
        <h1 className="font-heading text-headline-story">कार्यक्रम और प्रतियोगिताएँ</h1>
        <TextLink href="/events/entry">अपना पंजीकरण देखें</TextLink>
      </div>
      <nav aria-label="कार्यक्रम का समय" className="flex flex-wrap gap-2">
        <Link aria-current={time === "upcoming" ? "page" : undefined} className={buttonClass(time === "upcoming" ? "dark" : "secondary")} href={href("time", "upcoming")}>आगामी</Link>
        <Link aria-current={time === "past" ? "page" : undefined} className={buttonClass(time === "past" ? "dark" : "secondary")} href={href("time", "past")}>बीते</Link>
      </nav>
      <form action="/events" className="grid grid-cols-2 items-end gap-3 border-y border-border py-3 lg:grid-cols-4">
        <input type="hidden" name="time" value={time} />
        <label className="grid gap-1 font-semibold">प्रकार
          <select className={controlClass} name="kind" defaultValue={filters.get("kind") ?? ""}>
            <option value="">सभी</option><option value="EVENT">कार्यक्रम</option><option value="COMPETITION">प्रतियोगिता</option>
          </select>
        </label>
        {([["community", "समुदाय", communities], ["region", "क्षेत्र", regions]] as const).map(([name, label, options]) => (
          <label key={name} className="grid gap-1 font-semibold">{label}
            <select className={controlClass} name={name} defaultValue={filters.get(name) ?? ""}>
              <option value="">सभी</option>
              {filters.get(name) && !options?.data.some(({ slug }) => slug === filters.get(name)) && (
                <option value={filters.get(name)!}>{filters.get(name)}</option>
              )}
              {options?.data.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
        ))}
        <button className={buttonClass("secondary")}>लागू करें</button>
      </form>
      {(!communities || !regions) && <LoadError message="कुछ फ़िल्टर लोड नहीं हो सके।" />}
      {!result ? <LoadError message="कार्यक्रम अभी नहीं खुल सके।" /> : (
        <section>
          <SectionTitle>{time === "upcoming" ? "आगामी कार्यक्रम" : "बीते कार्यक्रम"}</SectionTitle>
          {result.data.length ? <EventList events={result.data} /> : <EmptyState title="कोई कार्यक्रम नहीं मिला" />}
          <nav aria-label="कार्यक्रम के पन्ने" className="mt-4 flex gap-2">
            {result.page > 1 && <Link className={buttonClass("secondary")} href={href("page", String(result.page - 1))}>पिछला पन्ना</Link>}
            {result.page * result.limit < result.total && <Link className={buttonClass("secondary")} href={href("page", String(result.page + 1))}>अगला पन्ना</Link>}
          </nav>
        </section>
      )}
    </div>
  );
}
