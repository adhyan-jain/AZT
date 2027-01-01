import Link from "next/link";
import { Breadcrumb } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { articleHtml } from "@/lib/sanitize";
import type { GalleryCard, MediaPicture } from "@/lib/site-content";

export function ContentPage({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="page-wrap public-page">
    <Breadcrumb items={[{ label: "Home", href: "/" }, { label: title }]} />
    <h1 className="mb-4 font-heading text-headline-lead">{title}</h1>
    {children}
  </div>;
}

export function ContentBody({ body }: { body: string }) {
  return <div className="article-content max-w-3xl" dangerouslySetInnerHTML={{ __html: articleHtml(body) }} />;
}

export function Picture({ picture, cover = false }: { picture: MediaPicture; cover?: boolean }) {
  return <figure>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={picture.url} alt={picture.alt} loading="lazy"
      className={cover ? "aspect-video w-full object-cover" : "max-h-[70vh] max-w-full object-contain"}
      style={{ objectPosition: `${picture.focalX * 100}% ${picture.focalY * 100}%` }} />
    {!cover && (picture.caption || picture.credit) && <figcaption className="text-meta text-muted">
      {picture.caption} {picture.credit && <span className="block">{picture.credit}</span>}
    </figcaption>}
  </figure>;
}

export function GalleryCards({ galleries, masonry = false }: { galleries: GalleryCard[]; masonry?: boolean }) {
  if (masonry) return <ul className="public-gallery">{galleries.map((gallery) => <li key={gallery.slug}>
    <Link href={`/gallery/${gallery.slug}`} className="public-card">
      {gallery.cover && <Picture picture={gallery.cover} cover />}
      <strong className="block py-2">{gallery.title}</strong>
    </Link>
  </li>)}</ul>;
  return <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {galleries.map((gallery) => <li key={gallery.slug} className="border-b border-border pb-2">
      {gallery.cover && <Picture picture={gallery.cover} cover />}
      <Link href={`/gallery/${gallery.slug}`} className="inline-flex min-h-11 items-center font-heading text-headline-story underline">{gallery.title}</Link>
    </li>)}
  </ul>;
}

export function ContentState({ failed, empty = "Nothing published here yet", text }: { failed?: boolean; empty?: string; text?: string }) {
  return failed ? <LoadError message="Could not load content right now." /> : <EmptyState title={empty} text={text} />;
}

export function CounterpartTabs({ items, active }: { items: [string, string][]; active: string }) {
  return <nav className="public-pills" aria-label="Related pages" lang="en">
    {items.map(([href, label]) => <Link href={href} key={href} aria-current={active === href ? "page" : undefined}>{label}</Link>)}
  </nav>;
}
