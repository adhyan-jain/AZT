"use client";

import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import IssueCover from "./issue-cover";
import { issueRange } from "@/lib/issues";
import { issueLinks } from "@/lib/nav";
import type { Edition } from "@/types";

/** Front pages in date order, newest last. The one in the middle is the one "Read the Paper" opens. */
export default function IssueCarousel({ title, editions, late, failed }: { title: string; editions: Edition[]; late?: boolean; failed?: boolean }) {
  const last = editions.length - 1;
  const [viewport, embla] = useEmblaCarousel({ startIndex: Math.max(last, 0), containScroll: false, align: "center" });
  const [index, setIndex] = useState(Math.max(last, 0));
  useEffect(() => {
    if (!embla) return;
    const sync = () => setIndex(embla.selectedScrollSnap());
    embla.on("select", sync).on("reInit", sync);
    return () => { embla.off("select", sync).off("reInit", sync); };
  }, [embla]);
  const selected = editions[index];

  return <>
    <div className="page-wrap">
      <h2 className="public-section-title">{selected && index !== last ? "Past Issue" : title}</h2>
    </div>
    <p aria-live="polite">{selected ? `${late && index === last ? "Latest available issue · " : ""}${issueRange(selected)}`
      : failed ? "Could not load issue details right now." : "No issue available yet."}</p>
    <div className="flex flex-wrap justify-center gap-3">
      {(selected || failed) && <Link className="public-button public-button-white"
        href={selected ? `/digital-paper/${selected.slug}` : issueLinks.current.href}>Read the Paper</Link>}
      <Link className="public-button public-button-outline" href="/archive">Past Papers</Link>
    </div>
    {selected && <div className="public-covers" role="group" aria-roledescription="carousel" aria-label="Newspaper issues">
      <div className="public-covers-view" ref={viewport}>
        <ul>
          {editions.map((row, i) => <li key={row.slug} data-selected={i === index}
            // A side cover moves to the middle first; only the middle one opens.
            onClickCapture={(event) => { if (i !== index) { event.preventDefault(); embla?.scrollTo(i); } }}
            // Keyboard focus only: a mouse press also focuses, and that would open the side cover at once.
            onFocus={(event) => { if (event.target.matches(":focus-visible")) embla?.scrollTo(i); }}>
            <IssueCover edition={row} />
          </li>)}
        </ul>
      </div>
      {editions.length > 1 && <>
        <button type="button" className="public-covers-arrow" data-side="previous" aria-label="Older issue"
          disabled={index === 0} onClick={() => embla?.scrollPrev()}><ChevronLeft aria-hidden size={24} /></button>
        <button type="button" className="public-covers-arrow" data-side="next" aria-label="Newer issue"
          disabled={index === last} onClick={() => embla?.scrollNext()}><ChevronRight aria-hidden size={24} /></button>
      </>}
    </div>}
  </>;
}
