"use client";

/* eslint-disable @next/next/no-img-element -- access is checked by the API on every request */
import { useEffect, useState } from "react";
import PageThumbnails from "@/components/azt/page-thumbnails";
import StoryRegions, { type Region } from "@/components/azt/story-regions";
import type { PageStory } from "./EpaperViewerClient";
import type { PDFViewerInnerProps } from "./PDFViewerInner";
import { useCanvasWidth, usePageTurn, useSpread } from "./reader-view";

function hotspots(stories: PageStory[], page: number) {
  const regions: Region[] = [];
  const slugs = new Map<string, string>();
  for (const story of stories) {
    const areas = story.pageLinks?.find((link) => link.pageNumber === page)?.regions;
    if (!Array.isArray(areas)) continue;
    areas.forEach((area, i) => {
      if (!area || ![area.x, area.y, area.w, area.h].every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1)) return;
      const id = `${story.id}-${i}`;
      regions.push({ id, kind: "story", label: story.title, x: area.x * 100, y: area.y * 100, w: area.w * 100, h: area.h * 100 });
      slugs.set(id, story.slug);
    });
  }
  return { regions, slugs };
}

function PageImage({ src, page, width, rotation, stories, openStory, onReady, onError }: {
  src: string; page: number; width: number; rotation: number; stories: PageStory[]; openStory: (slug: string) => void; onReady: () => void; onError: () => void;
}) {
  const [ratio, setRatio] = useState(0.72);
  const sideways = rotation % 180 !== 0;
  const height = sideways ? width : width / ratio;
  const naturalWidth = sideways ? width * ratio : width;
  const { regions, slugs } = hotspots(stories, page);
  return <div className="relative shrink-0" style={{ width, height: sideways ? naturalWidth : height }}>
    <div className="absolute top-1/2 left-1/2" style={{ width: naturalWidth, height, transform: `translate(-50%, -50%) rotate(${rotation}deg)` }}>
      <StoryRegions regions={regions} onSelect={(id) => { const slug = slugs.get(id); if (slug) openStory(slug); }}>
        <img src={src} alt={`अख़बार का पन्ना ${page}`} onError={onError}
          onLoad={(event) => { onReady(); const image = event.currentTarget; if (image.naturalHeight) setRatio(image.naturalWidth / image.naturalHeight); }}
          className="block w-full object-contain" style={{ height }} />
      </StoryRegions>
    </div>
  </div>;
}

export default function ImagePages({ slug, count = 0, pageNumber, zoom, rotation, fit, spread, animate, low, gesture, stories, openStory, aside, onSelectPage, onLoadSuccess, onLoadError, onPageReady }: PDFViewerInnerProps) {
  const src = (page: number, size: "preview" | "thumb") => `/api/editions/${encodeURIComponent(slug ?? "")}/pages/${page}/${size}`;
  const { canvas, available } = useCanvasWidth();
  usePageTurn(canvas, pageNumber, animate);
  const double = useSpread(spread) && pageNumber < count;

  useEffect(() => {
    if (count) onLoadSuccess(count);
    else onLoadError();
    // The parent passes new functions on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const from = Math.max(1, Math.min(pageNumber - 3, count - 6));
  const nearby = Array.from({ length: Math.min(7, count) }, (_, i) => from + i);
  const thumbnail = (p: number) => <img src={src(p, "thumb")} alt="" loading="lazy" className="h-full w-full object-contain" />;
  const width = Math.max(1, double ? (available - 8) / 2 : available);
  const size = (fit ? width : Math.min(700, width)) * zoom;

  return <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
    <div className="order-2 lg:order-none lg:overflow-y-auto">
      <div className="lg:hidden"><PageThumbnails pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} /></div>
      <div className="hidden lg:block"><PageThumbnails vertical pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} /></div>
    </div>
    <div ref={canvas} {...gesture} tabIndex={0} role="region" aria-label={`पन्ना ${pageNumber}`} style={{ touchAction: zoom > 1 ? "pan-x pan-y" : "pan-y" }}
      className="order-1 flex min-h-[60dvh] min-w-0 flex-1 touch-pan-y overflow-auto bg-charcoal-light p-3 lg:order-none lg:min-h-0">
      <div className="m-auto flex h-fit gap-2">
        {(double ? [pageNumber, pageNumber + 1] : [pageNumber]).map((page) =>
          <PageImage key={page} src={src(page, low ? "thumb" : "preview")} page={page} width={size} rotation={rotation}
            stories={stories} openStory={openStory} onReady={() => onPageReady(pageNumber)} onError={onLoadError} />,
        )}
      </div>
    </div>
    <div className="order-3 flex lg:order-none">{aside}</div>
  </div>;
}
