import Highlight from "@/components/azt/highlight";
import { readHighlights } from "@/lib/search-highlight";
import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Breadcrumb, SectionTitle, TextLink } from "@/components/azt/heading";
import { Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { Registration } from "@/components/events/registration";
import { buttonClass } from "@/components/ui/button";
import { errorStatus } from "@/lib/api";
import { eventHref, eventKinds, localEventDate, showEventDate } from "@/lib/events";
import { publicEvent } from "@/lib/events-api";
import { site } from "@/lib/nav";
import { articleHtml } from "@/lib/sanitize";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ highlight?: string }> };

async function getEvent(slug: string) {
  try {
    return (await publicEvent(decodeURIComponent(slug))).data;
  } catch (error) {
    unstable_rethrow(error);
    if (errorStatus(error) === 404) notFound();
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getEvent((await params).slug);
  if (!event) return { title: "Events", robots: { index: false } };
  const url = eventHref(event.slug);
  return {
    title: event.title, description: event.summary, alternates: { canonical: url },
    openGraph: { title: event.title, description: event.summary, url, locale: "hi_IN", siteName: site.name },
  };
}

export default async function EventPage({ params, searchParams }: Props) {
  const event = await getEvent((await params).slug);
  const terms = readHighlights((await searchParams).highlight);
  if (!event) return <div className="page-wrap py-6"><LoadError message="यह कार्यक्रम अभी नहीं खुल सका।" /></div>;
  const href = eventHref(event.slug);
  const time = (value: string) => event.allDay ? localEventDate(value) : value;
  const note = event.state === "CANCELLED" ? "कार्यक्रम रद्द है।" : event.state === "POSTPONED" ? "कार्यक्रम स्थगित है।" : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary,
    url: site.url + href,
    inLanguage: "hi",
    startDate: time(event.startsAt),
    endDate: event.endsAt ? time(event.endsAt) : undefined,
    eventStatus: event.state === "CANCELLED" ? "https://schema.org/EventCancelled"
      : event.state === "POSTPONED" ? "https://schema.org/EventPostponed"
      : event.state === "PUBLISHED" ? "https://schema.org/EventScheduled" : undefined,
    location: { "@type": "Place", name: event.venue, address: event.address, hasMap: event.mapUrl ?? undefined },
    organizer: { name: event.organiser },
    image: event.coverUrl ? site.url + event.coverUrl : undefined,
  };

  return (
    <article className="page-wrap space-y-6 py-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Events", href: "/events" }, { label: event.title }]} />
      <header className="border-b-2 border-charcoal pb-3">
        <p className="font-semibold text-muted">{eventKinds[event.kind]}</p>
        <h1 className="font-heading text-headline-story"><Highlight text={event.title} terms={terms} /></h1>
        <p className="mt-2 max-w-prose"><Highlight text={event.summary} terms={terms} /></p>
      </header>
      {(note || event.publicNote) && <Notice tone={note ? "warning" : "info"}>{[note, event.publicNote].filter(Boolean).join(" ")}</Notice>}
      <div className="grid gap-5 md:grid-cols-2">
        <dl className="grid content-start gap-3">
          <div><dt className="font-bold">तारीख</dt><dd>
            <time dateTime={time(event.startsAt)}>{showEventDate(event.startsAt, event.allDay)}</time>
            {event.endsAt && <> से <time dateTime={time(event.endsAt)}>{showEventDate(event.endsAt, event.allDay)}</time></>}
            {event.allDay && " · पूरा दिन"}
          </dd></div>
          <div><dt className="font-bold">स्थान</dt><dd><Highlight text={event.venue} terms={terms} /><br />{event.address}</dd></div>
          <div><dt className="font-bold">आयोजक</dt><dd>{event.organiser}</dd></div>
          {event.contact && <div><dt className="font-bold">आयोजक से संपर्क</dt><dd className="whitespace-pre-line break-words">{event.contact}</dd></div>}
          <div className="flex flex-wrap gap-2">
            <a href={`/api${href}/calendar.ics`} className={buttonClass("secondary")} download>कैलेंडर में जोड़ें</a>
            {event.mapUrl && <a href={event.mapUrl} className={buttonClass("secondary")}>रास्ता देखें</a>}
          </div>
        </dl>
        {event.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- Private-origin media requires the checked URL.
          <img src={event.coverUrl} alt="" className="max-h-80 w-full object-contain" />
        )}
      </div>
      {event.body && <div className="story-body max-w-prose" dangerouslySetInnerHTML={{ __html: articleHtml(event.body) }} />}
      {event.story && <TextLink href={`/articles/${encodeURIComponent(event.story.slug)}`}>{event.story.title}</TextLink>}
      {(event.rules || event.ageBands.length > 0) && (
        <section>
          <SectionTitle>Rules and Eligibility</SectionTitle>
          {event.rules && <p className="whitespace-pre-line">{event.rules}</p>}
          {event.ageBands.length > 0 && <ul className="mt-3 list-disc pl-6">
            {event.ageBands.map(({ label, minAge, maxAge, seatsLeft }) => (
              <li key={minAge}>{label} ({minAge}–{maxAge} साल){seatsLeft !== undefined && ` · ${seatsLeft} सीटें बाकी`}</li>
            ))}
          </ul>}
        </section>
      )}
      <section>
        <SectionTitle href="/events/entry" linkLabel="View my registration">Registration</SectionTitle>
        <div className="mb-3 space-y-1">
          {event.registration.opensAt && <p>शुरू {showEventDate(event.registration.opensAt)}</p>}
          {event.registration.closesAt && <p>अंतिम समय {showEventDate(event.registration.closesAt)}</p>}
          {event.registration.seatsLeft !== undefined && <p>{event.registration.seatsLeft} सीटें बाकी</p>}
          {event.registration.open && event.registration.waitlistEnabled && <p>सीटें भरने पर नाम प्रतीक्षा सूची में जाएगा।</p>}
        </div>
        {event.registration.open ? <Registration event={{ slug: event.slug, startsAt: event.startsAt, ageBands: event.ageBands }} />
          : <Notice tone="info">{event.registration.reason}</Notice>}
      </section>
      {event.results.length > 0 && (
        <section>
          <SectionTitle>Results</SectionTitle>
          <ul className="divide-y divide-border">
            {event.results.map(({ name, ageBand, rank, locality }, index) => (
              <li key={index} className="py-2">{rank !== null && `${rank}. `}<strong>{name}</strong> · {[ageBand, locality].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
        </section>
      )}
      {event.gallery.length > 0 && (
        <section>
          <SectionTitle>Photos</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {event.gallery.map(({ url, altText, caption, credit }) => (
              <figure key={url}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Every image request rechecks publication and consent. */}
                <img src={url} alt={altText} loading="lazy" className="max-h-80 w-full object-contain" />
                {(caption || credit) && <figcaption className="mt-1">{[caption, credit].filter(Boolean).join(" · ")}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
