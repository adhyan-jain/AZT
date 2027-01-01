"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Region = {
  id: string;
  kind: "story" | "ad" | "excluded";
  /** Reading order, shown on story regions. */
  order?: number;
  label: string;
  /** Percentages of the page image. */
  x: number;
  y: number;
  w: number;
  h: number;
};

const kinds = {
  story: "border-2 border-region bg-region/5",
  ad: "border-2 border-dashed border-gold bg-gold/10",
  excluded:
    "border-2 border-dotted border-muted bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgba(107,100,96,0.25)_6px_8px)]",
};

/** Boxes over a page image. Selection only; dragging/resizing belongs to the page checker. */
export default function StoryRegions({
  regions,
  selectedId,
  onSelect,
  children,
}: {
  regions: Region[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** The page image. */
  children: ReactNode;
}) {
  return (
    <div className="relative">
      {children}
      {regions.map((r) => {
        const selected = r.id === selectedId;
        return (
          <button
            key={r.id}
            type="button"
            aria-pressed={selected}
            aria-label={r.label}
            onClick={() => onSelect?.(r.id)}
            style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}
            className={cn("absolute min-h-11 min-w-11", selected ? "border-4 border-newspaper-red" : kinds[r.kind])}
          >
            {r.kind === "story" && r.order !== undefined && (
              <span className={cn("absolute top-0 left-0 flex size-6 items-center justify-center text-meta font-bold text-white", selected ? "bg-newspaper-red" : "bg-region")}>
                {r.order}
              </span>
            )}
            {selected && <span aria-hidden className="absolute -right-2 -bottom-2 size-4 border-2 border-white bg-newspaper-red" />}
          </button>
        );
      })}
    </div>
  );
}

export function RegionLegend() {
  const rows: [string, string][] = [
    ["border-4 border-newspaper-red", "Thick red border: selected region"],
    [kinds.story, "Blue border: story, number is reading order"],
    [kinds.ad, "Gold dashed border: advertisement (kept)"],
    [kinds.excluded, "Dotted and striped: excluded region, can be restored"],
  ];
  return (
    <ul className="flex flex-col gap-2 text-meta">
      {rows.map(([box, text]) => (
        <li key={text} className="flex items-center gap-3">
          <span aria-hidden className={cn("size-6 shrink-0", box)} />
          {text}
        </li>
      ))}
    </ul>
  );
}
