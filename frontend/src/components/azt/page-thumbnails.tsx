"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Dark strip of page buttons; the selected one has a gold border. */
export default function PageThumbnails({
  pages,
  current,
  onSelect,
  render,
  vertical,
}: {
  pages: number[];
  current: number;
  onSelect: (page: number) => void;
  render?: (page: number) => ReactNode;
  vertical?: boolean;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = list.current;
    const button = ul?.querySelector("[aria-current=page]");
    if (!ul || !button || vertical) return;
    // Scroll only the strip; scrollIntoView would move the whole page.
    const box = button.getBoundingClientRect();
    const frame = ul.getBoundingClientRect();
    ul.scrollBy({ left: box.left + box.width / 2 - frame.left - frame.width / 2 });
  }, [current, vertical]);

  return (
    <ul ref={list} aria-label="Pages" className={cn("public-thumbnails on-dark flex gap-2 bg-charcoal p-2", vertical ? "flex-col" : "overflow-x-auto")}>
      {pages.map((p) => (
        <li key={p} className="shrink-0">
          <button
            type="button"
            aria-current={p === current ? "page" : undefined}
            aria-label={`Page ${p}`}
            onClick={() => onSelect(p)}
            className="flex w-16 flex-col items-center gap-1 text-meta text-white tabular-nums"
          >
            <span className={cn("flex h-20 w-full items-center justify-center overflow-hidden border-2 bg-paper text-charcoal", p === current ? "border-gold" : "border-transparent")}>
              {render?.(p)}
            </span>
            {p}
          </button>
        </li>
      ))}
    </ul>
  );
}
