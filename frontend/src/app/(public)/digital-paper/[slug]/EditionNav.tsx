"use client";

import { ChevronLeft, ChevronRight, List } from "lucide-react";
import Link from "next/link";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";

export type EditionLink = { slug: string; label: string };

const href = (slug: string) => `/digital-paper/${encodeURIComponent(slug)}`;

function Step({ edition, label, children }: { edition?: EditionLink; label: string; children: React.ReactNode }) {
  return edition
    ? <Link href={href(edition.slug)} className="public-button public-button-outline" aria-label={`${label}: ${edition.label}`}>{children}</Link>
    : <button type="button" className="public-button public-button-outline" disabled aria-label={label}>{children}</button>;
}

/** Previous, list and next, like the chapter bar of an online novel. `editions` runs oldest first. */
export default function EditionNav({ editions, current, container, compact, label = "Editions" }: { editions: EditionLink[]; current: string; container?: HTMLElement; compact?: boolean; label?: string }) {
  const extra = compact ? "sr-only" : "max-sm:sr-only";
  const at = editions.findIndex((edition) => edition.slug === current);
  if (at < 0) return null;
  return <nav aria-label={label} className="public-edition-nav">
    <Step edition={editions[at - 1]} label="Previous edition"><ChevronLeft aria-hidden size={18} /><span>Previous<span className={extra}> edition</span></span></Step>
    <Menu>
      <MenuTrigger className="public-button public-button-outline"><List aria-hidden size={18} /><span><span className={extra}>All </span>Editions</span></MenuTrigger>
      <MenuContent align="center" container={container} className="max-h-[60svh] overflow-y-auto">
        {[...editions].reverse().map((edition) => <MenuItem key={edition.slug} asChild>
          <Link href={href(edition.slug)} aria-current={edition.slug === current ? "page" : undefined} className="aria-[current=page]:font-bold aria-[current=page]:text-newspaper-red">{edition.label}</Link>
        </MenuItem>)}
      </MenuContent>
    </Menu>
    <Step edition={editions[at + 1]} label="Next edition"><span>Next<span className={extra}> edition</span></span><ChevronRight aria-hidden size={18} /></Step>
  </nav>;
}
