"use client";

/* eslint-disable @next/next/no-img-element -- access is checked by the API on every request */
import { useEffect, useState } from "react";
import PageThumbnails from "@/components/azt/page-thumbnails";
import StoryRegions, { type Region } from "@/components/azt/story-regions";
import type { PageStory } from "./EpaperViewerClient";
import PageStage from "./PageStage";
import type { PDFViewerInnerProps } from "./PDFViewerInner";
import { useCanvasWidth, usePageTurn } from "./reader-view";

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
      slugs.set(id, String(story.id));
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
        <img src={src} alt={`Newspaper page ${page}`} onError={onError}
          onLoad={(event) => { onReady(); const image = event.currentTarget; if (image.naturalHeight) setRatio(image.naturalWidth / image.naturalHeight); }}
          className="block w-full object-contain" style={{ height }} />
      </StoryRegions>
    </div>
  </div>;
}

export default function ImagePages({ slug, count = 0, pageNumber, zoom, rotation, step, gesture, stories, openStory, aside, onSelectPage, onLoadSuccess, onLoadError, onPageReady }: PDFViewerInnerProps) {
  const src = (page: number, size: "preview" | "thumb") => `/api/editions/${encodeURIComponent(slug ?? "")}/pages/${page}/${size}`;
  const { canvas, available } = useCanvasWidth();
  usePageTurn(canvas, pageNumber);
  const double = step === 2 && pageNumber < count;
  // On a laptop, 100% means the whole page is on screen.
  const [tallest, setTallest] = useState(Infinity);
  useEffect(() => {
    const fit = () => {
      const top = canvas.current ? canvas.current.getBoundingClientRect().top + window.scrollY : 0;
      setTallest(window.matchMedia("(min-width: 1024px)").matches ? Math.max(420, window.innerHeight - top - 28) : Infinity);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [canvas]);

  useEffect(() => {
    if (count) onLoadSuccess(count);
    else onLoadError();
    // The parent passes new functions on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  // Fetch the neighbouring pages early so a swipe does not land on a blank page.
  useEffect(() => {
    for (const page of [pageNumber - 1, pageNumber + 1]) {
      if (page >= 1 && page <= count) new Image().src = `/api/editions/${encodeURIComponent(slug ?? "")}/pages/${page}/preview`;
    }
  }, [slug, pageNumber, count]);

  const all = Array.from({ length: count }, (_, i) => i + 1);
  const thumbnail = (p: number) => <img src={src(p, "thumb")} alt="" loading="lazy" className="h-full w-full object-contain" />;
  const width = Math.max(1, double ? (available - 8) / 2 : available);
  const size = Math.min(700, width, rotation % 180 ? Infinity : tallest * 0.69) * zoom;

  return <div className="public-reader-pages">
    <PageStage page={pageNumber} count={count} step={step} go={onSelectPage}>
    <div ref={canvas} {...gesture} tabIndex={0} role="region" aria-label={`Page ${pageNumber}`} style={{ touchAction: zoom > 1 ? "pan-x pan-y" : "pan-y" }}
      className="public-reader-canvas on-dark">
      <div className="mx-auto flex w-max gap-2">
        {(double ? [pageNumber, pageNumber + 1] : [pageNumber]).map((page) =>
          <PageImage key={page} src={src(page, "preview")} page={page} width={size} rotation={rotation}
            stories={stories} openStory={openStory} onReady={() => onPageReady(pageNumber)} onError={onLoadError} />,
        )}
      </div>
    </div>
    </PageStage>
    <PageThumbnails pages={all} current={pageNumber} onSelect={onSelectPage} render={thumbnail} />
    {aside}
  </div>;
}
