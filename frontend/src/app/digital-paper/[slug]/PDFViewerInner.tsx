"use client";

import { useState, type ReactNode } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import PageThumbnails from "@/components/azt/page-thumbnails";
import type { PageStory } from "./EpaperViewerClient";
import { useCanvasWidth, usePageTurn, useSpread, type Gestures } from "./reader-view";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

// Newspaper PDFs can run 200MB+. pdf.js only ever streams the bytes it needs
// for the visible page (via HTTP Range requests — S3 supports these
// natively), but the default 64KB chunk size means a multi-MB page image
// needs dozens of round trips to assemble. A larger chunk trades a slightly
// bigger single fetch for far fewer round trips, which matters most on
// higher-latency connections to the S3 region.
const documentOptions = {
  rangeChunkSize: 1024 * 1024, // 1MB
};

// react-pdf's <Thumbnail> wraps the page in a link, which cannot sit inside the page button.
const thumbnail = (p: number) => <Page pageNumber={p} width={60} renderTextLayer={false} renderAnnotationLayer={false} />;

export interface PDFViewerInnerProps {
  fileUrl: string;
  /** Used only by the image reader. */
  slug?: string;
  count?: number;
  pageNumber: number;
  zoom: number;
  rotation: number;
  fit: boolean;
  spread: boolean;
  animate: boolean;
  low: boolean;
  gesture: Gestures;
  stories: PageStory[];
  openStory: (slug: string) => void;
  aside: ReactNode;
  onSelectPage: (page: number) => void;
  onLoadSuccess: (numPages: number) => void;
  onLoadError: () => void;
  onPageReady: (page: number) => void;
}

export default function PDFViewerInner({
  fileUrl,
  pageNumber,
  zoom, rotation, fit, spread, animate, gesture,
  aside,
  onSelectPage,
  onLoadSuccess,
  onLoadError,
  onPageReady,
}: PDFViewerInnerProps) {
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [numPages, setNumPages] = useState(0);

  const percent =
    progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : null;
  const loadedMb = progress ? (progress.loaded / 1024 / 1024).toFixed(1) : null;
  const totalMb = progress ? (progress.total / 1024 / 1024).toFixed(1) : null;

  // Only nearby pages get thumbnails: each one costs a download of that page.
  const from = Math.max(1, Math.min(pageNumber - 3, numPages - 6));
  const nearby = Array.from({ length: Math.min(7, numPages) }, (_, i) => from + i);
  const { canvas, available } = useCanvasWidth();
  usePageTurn(canvas, pageNumber, animate);
  const double = useSpread(spread) && pageNumber < numPages;
  const width = Math.max(1, double ? (available - 8) / 2 : available);
  const size = (fit ? width : Math.min(700, width)) * zoom;

  return (
    <Document
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
      file={fileUrl}
      options={documentOptions}
      onLoadProgress={setProgress}
      onLoadSuccess={({ numPages }) => {
        setNumPages(numPages);
        onLoadSuccess(numPages);
      }}
      onLoadError={onLoadError}
      loading={
        <div role="status" className="m-auto w-64 p-12 text-center">
          <p>{percent !== null ? `पन्ना खुल रहा है… ${percent}%` : "पन्ना खुल रहा है…"}</p>
          {loadedMb && totalMb && (
            <>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full bg-gold" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-1 text-meta text-on-dark-muted">
                {loadedMb} / {totalMb} MB
              </p>
            </>
          )}
        </div>
      }
    >
      <div className="order-2 lg:order-none lg:overflow-y-auto">
        <div className="lg:hidden">
          <PageThumbnails pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} />
        </div>
        <div className="hidden lg:block">
          <PageThumbnails vertical pages={nearby} current={pageNumber} onSelect={onSelectPage} render={thumbnail} />
        </div>
      </div>
      <div
        ref={canvas}
        {...gesture}
        style={{ touchAction: zoom > 1 ? "pan-x pan-y" : "pan-y" }}
        tabIndex={0}
        role="region"
        aria-label={`पृष्ठ ${pageNumber}`}
        className="order-1 flex touch-pan-y min-h-[60dvh] min-w-0 lg:min-h-0 flex-1 overflow-auto bg-charcoal-light p-3 lg:order-none"
      >
        <div className="m-auto flex h-fit gap-2">
          {(double ? [pageNumber, pageNumber + 1] : [pageNumber]).map((number) =>
            <RotatablePage key={number} number={number} size={size} rotation={rotation} onReady={() => onPageReady(pageNumber)} />,
          )}
        </div>
      </div>
      <div className="order-3 flex lg:order-none">{aside}</div>
    </Document>
  );
}

function RotatablePage({ number, size, rotation, onReady }: { number: number; size: number; rotation: number; onReady: () => void }) {
  const [original, setOriginal] = useState(0);
  return <Page pageNumber={number} width={size} rotate={(original + rotation) % 360}
    onLoadSuccess={(page) => setOriginal(page.rotate)} onRenderSuccess={onReady} renderTextLayer renderAnnotationLayer />;
}
