"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import IssueCover from "./issue-cover";
import { formatDate, issueRange } from "@/lib/issues";
import { issueLinks } from "@/lib/nav";
import type { Edition } from "@/types";

/** Front pages fanned around the chosen one, newest chosen first. It wraps round, so both sides stay filled. */
export default function IssueCarousel({ title, editions, late, failed }: { title: string; editions: Edition[]; late?: boolean; failed?: boolean }) {
  const count = editions.length;
  const last = count - 1;
  const [picked, setIndex] = useState(last);
  const index = Math.min(Math.max(picked, 0), Math.max(last, 0));
  const selected = editions[index];
  const step = (by: number) => setIndex((index + by + count) % count);
  const press = useRef<number | null>(null);
  const swiped = useRef(false);
  /** Places from the middle, the short way round. */
  const offset = (i: number) => {
    const ahead = (i - index + count) % count;
    return ahead > count / 2 ? ahead - count : ahead;
  };

  return <>
    <div className="page-wrap">
      <h2 className="public-section-title">{selected && index !== last ? "Past Issue" : title}</h2>
    </div>
    <p aria-live="polite">{selected ? `${late && index === last ? "Latest available issue · " : ""}${issueRange(selected)}`
      : failed ? "Could not load issue details right now." : "No issue available yet."}</p>
    {selected && <div className="public-covers" role="group" aria-roledescription="carousel" aria-label="Newspaper issues"
      onKeyDown={(event) => { if (count > 1 && event.key === "ArrowLeft") step(-1); if (count > 1 && event.key === "ArrowRight") step(1); }}>
      <ul
        onPointerDown={(event) => { press.current = event.clientX; swiped.current = false; }}
        onPointerUp={(event) => {
          const moved = press.current === null ? 0 : event.clientX - press.current;
          press.current = null;
          if (count > 1 && Math.abs(moved) > 40) { swiped.current = true; step(moved < 0 ? 1 : -1); }
        }}
        // A swipe must not also open the cover under the finger.
        onClickCapture={(event) => { if (swiped.current) { event.preventDefault(); event.stopPropagation(); swiped.current = false; } }}>
        {editions.map((row, i) => {
          const at = offset(i);
          return <li key={row.slug} data-at={Math.abs(at) > 2 ? "away" : at} inert={Math.abs(at) > 2}
            // A side cover moves to the middle first; only the middle one opens.
            onClickCapture={(event) => { if (at && !swiped.current) { event.preventDefault(); setIndex(i); } }}
            // Keyboard focus only: a mouse press also focuses, and that would open the side cover at once.
            onFocus={(event) => { if (event.target.matches(":focus-visible")) setIndex(i); }}>
            <IssueCover edition={row} />
          </li>;
        })}
      </ul>
      {count > 1 && <>
        <button type="button" className="public-covers-arrow" data-side="previous" aria-label="Older issue"
          onClick={() => step(-1)}><ChevronLeft aria-hidden size={24} /></button>
        <button type="button" className="public-covers-arrow" data-side="next" aria-label="Newer issue"
          onClick={() => step(1)}><ChevronRight aria-hidden size={24} /></button>
      </>}
    </div>}
    {count > 1 && <div className="public-covers-months">
      {editions.map((row, i) => Math.abs(offset(i)) <= 2 && <button type="button" key={row.slug} aria-pressed={i === index}
        onClick={() => setIndex(i)}>{row.startDate ? formatDate(row.startDate, { month: "short", year: "numeric" }) : row.title}</button>)}
    </div>}
    <div className="public-covers-actions">
      {(selected || failed) && <Link className="public-button public-button-white"
        href={selected ? `/digital-paper/${selected.slug}` : issueLinks.current.href}>Read the Paper</Link>}
      <Link className="public-button public-button-outline" href="/archive">Past Papers</Link>
    </div>
  </>;
}
