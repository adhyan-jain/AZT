"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** The page with previous and next arrows over its sides. */
export default function PageStage({ page, count, step, go, children }: { page: number; count: number; step: number; go: (page: number) => void; children: ReactNode }) {
  return <div className="public-reader-stage">
    {children}
    <button type="button" className="public-reader-arrow left-2" disabled={page <= 1} onClick={() => go(page - step)} aria-label="Previous page"><ChevronLeft aria-hidden /></button>
    <button type="button" className="public-reader-arrow right-2" disabled={page + step > count} onClick={() => go(page + step)} aria-label="Next page"><ChevronRight aria-hidden /></button>
  </div>;
}
