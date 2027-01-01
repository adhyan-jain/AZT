import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import IssueCarousel from "./issue-carousel";
import { ContentBody, CounterpartTabs, Picture } from "./site-content";
import { coverUrl, hasDigitalCopy } from "@/lib/issues";
import type { GalleryCard, StaticPage, Timeline } from "@/lib/site-content";
import type { Edition } from "@/types";

export function PublicSectionTitle({ title, href, label = "See All" }: { title: string; href?: string; label?: string }) {
  return <div className="public-section-head">
    <h2>{title}</h2>
    {href && <Link href={href} lang="en">{label} <ArrowRight aria-hidden size={16} /></Link>}
  </div>;
}

export function PaperBand({ title, edition, editions, late, failed }: {
  title: string; edition?: Edition | null; editions?: Edition[] | null; late?: boolean; failed?: boolean;
}) {
  // Date order, so older issues sit to the left of the newest.
  const covers = [...new Map([...(editions ?? []), ...(edition ? [edition] : [])].map((row) => [row.slug, row])).values()]
    .filter((row) => hasDigitalCopy(row) && coverUrl(row))
    .sort((x, y) => String(x.startDate).localeCompare(String(y.startDate)));
  return <section className="public-paper public-section">
    <IssueCarousel title={title} editions={covers} late={late} failed={failed} />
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
