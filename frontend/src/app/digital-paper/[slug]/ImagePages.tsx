"use client";

/* eslint-disable @next/next/no-img-element -- access is checked by the API on every request */
import { useEffect, type ComponentProps } from "react";
import PageThumbnails from "@/components/azt/page-thumbnails";
import type PDFViewerInner from "./PDFViewerInner";

/** Same layout as the PDF reader, drawn from the server's page previews. */
export default function ImagePages({ slug, count = 0, pageNumber, zoom, aside, onSelectPage, onLoadSuccess, onLoadError, onPageReady }: ComponentProps<typeof PDFViewerInner>) {
  const src = (page: number, size: "preview" | "thumb") => `/api/editions/${slug}/pages/${page}/${size}`;

  useEffect(() => {
    if (count) onLoadSuccess(count);
    else onLoadError();
    // The parent passes new functions on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const from = Math.max(1, Math.min(pageNumber - 3, count - 6));
  const nearby = Array.from({ length: Math.min(7, count) }, (_, i) => from + i);
  const thumbnail = (p: number) => <img src={src(p, "thumb")} alt="" loading="lazy" className="h-full w-full object-contain" />;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="order-2 lg:order-none lg:overflow-y-auto">
        <div className="lg:hidden">
          <PageThumbnails pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} />
        </div>
        <div className="hidden lg:block">
          <PageThumbnails vertical pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} />
        </div>
      </div>
      <div tabIndex={0} role="region" aria-label={`पृष्ठ ${pageNumber}`} className="order-1 flex min-h-[60dvh] min-w-0 flex-1 overflow-auto bg-charcoal-light p-3 lg:order-none lg:min-h-0">
        <img
          key={pageNumber}
          src={src(pageNumber, "preview")}
          alt={`अख़बार का पृष्ठ ${pageNumber}`}
          onLoad={() => onPageReady(pageNumber)}
          onError={onLoadError}
          className="m-auto h-fit"
          style={{ width: `calc(min(700px, 100vw - 24px) * ${zoom})`, maxWidth: "none" }}
        />
      </div>
      <div className="order-3 flex lg:order-none">{aside}</div>
    </div>
  );
}
