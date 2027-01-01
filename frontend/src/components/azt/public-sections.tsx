import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import IssueCover from "./issue-cover";
import { ContentBody, CounterpartTabs, Picture } from "./site-content";
import { coverUrl, hasDigitalCopy, issueRange } from "@/lib/issues";
import { issueLinks } from "@/lib/nav";
import type { GalleryCard, StaticPage, Timeline } from "@/lib/site-content";
import type { Edition } from "@/types";

export function PublicSectionTitle({ title, href, label = "See All" }: { title: string; href?: string; label?: string }) {
  return <div className="public-section-head">
    <h2>{title}</h2>
    {href && <Link href={href} lang="en">{label} <span aria-hidden>→</span></Link>}
  </div>;
}

export function PaperBand({ title, edition, editions, late, failed }: {
  title: string; edition?: Edition | null; editions?: Edition[] | null; late?: boolean; failed?: boolean;
}) {
  const covers = [...new Map([...(edition ? [edition] : []), ...(editions ?? [])].map((row) => [row.slug, row])).values()]
    .filter((row) => hasDigitalCopy(row) && coverUrl(row)).slice(0, 7);
  const [first, ...rest] = covers;
  const left = rest.filter((_, i) => i % 2 === 0).reverse();
  const fan = first ? [...left, first, ...rest.filter((_, i) => i % 2 !== 0)] : [];
  return <section className="public-paper public-section" data-covers={!!fan.length}>
    <div className="page-wrap">
      <h2 className="public-section-title">{title}</h2>
      <p>{edition ? `${late ? "Latest available issue · " : ""}${issueRange(edition)}` : failed ? "Could not load issue details right now." : "No issue available yet."}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {(edition || failed) && <Link className="public-button public-button-white"
          href={edition ? `/digital-paper/${edition.slug}` : issueLinks.current.href}>Read the Paper</Link>}
        <Link className="public-button public-button-outline" href="/archive">Past Papers</Link>
      </div>
    </div>
    {fan.length > 0 && <ul className="public-fan" aria-label="Newspaper covers">
      {fan.map((row, index) => <li key={row.slug}
        style={{ "--fan-position": index - left.length, zIndex: 9 - Math.abs(index - left.length) } as CSSProperties}>
        <IssueCover edition={row} />
      </li>)}
    </ul>}
  </section>;
}

export function PhotoRun({ galleries, title }: { galleries: GalleryCard[]; title: string }) {
  const featured = galleries.filter((gallery) => gallery.cover);
  if (!featured.length) return null;
  return <section className="public-section">
    <div className="page-wrap"><PublicSectionTitle title={title} href="/gallery" label="All Photos" /></div>
    <div className="public-photo-run">
      <ul>{featured.map((gallery) => gallery.cover && <li key={gallery.slug}>
        <Link href={`/gallery/${gallery.slug}`} className="public-card">
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element -- same-origin cleared CMS media */}
            <img src={gallery.cover.url} alt={gallery.cover.alt} width={550} height={390} loading="lazy"
              style={{ objectPosition: `${gallery.cover.focalX * 100}% ${gallery.cover.focalY * 100}%` }} />
            <figcaption>{gallery.title}</figcaption>
          </figure>
        </Link>
      </li>)}</ul>
    </div>
  </section>;
}

export function TimelineCards({ entries }: { entries: Timeline[] }) {
  return <ul className="public-about-stack">{entries.map((entry) => <li key={entry.id}>
    <Link href={`/achievements#milestone-${entry.id}`} className="public-card">
      {entry.picture && <div className="public-card-media"><Picture picture={entry.picture} cover /></div>}
      <div>
        <time className="font-bold text-newspaper-red" dateTime={entry.date}>{entry.date.slice(0, 4)}</time>
        <h3 className="block!">{entry.title}</h3>
      </div>
    </Link>
  </li>)}</ul>;
}

export function AboutBand({ page, entries = [], title, description, children }: {
  page?: StaticPage | null; entries?: Timeline[]; title: string; description?: string; children?: ReactNode;
}) {
  return <section className="public-about-band public-section">
    <div className={`page-wrap ${entries.length ? "public-about-grid" : ""}`}>
      <div className="public-about-intro">
        <h2>{title}</h2>
        {page?.body ? <div className="my-4"><ContentBody body={page.body} /></div> : description && <p className="public-intro">{description}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/about" className="public-button">About Us</Link>
          <Link href="/achievements" className="public-button public-button-outline">Our Achievements</Link>
        </div>
        {children}
      </div>
      {entries.length > 0 && <TimelineCards entries={entries} />}
    </div>
  </section>;
}

export function SendBand({ title }: { title: string }) {
  return <section className="public-send">
    <div className="page-wrap">
      <div><h2>{title}</h2><p>Share news from your community or neighbourhood.</p></div>
      <Link href="/submit" className="public-button public-button-white">Send News</Link>
    </div>
  </section>;
}

export function AboutTabs({ active }: { active: string }) {
  return <CounterpartTabs active={active} items={[
    ["/about", "About Us"], ["/achievements", "Our Achievements"], ["/team", "Our Team"],
    ["/directory", "Directory"], ["/contact", "Contact"],
  ]} />;
}
