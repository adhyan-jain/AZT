"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Download, Maximize, Minus, Plus, Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import AnalyticsView from "@/components/azt/analytics-view";
import { track } from "@/lib/analytics";
import { LoadingState } from "@/components/azt/messages";
import { Button, buttonClass } from "@/components/ui/button";
import { getPdfUrl } from "@/lib/api";
import { issueRange, pageCount } from "@/lib/issues";
import ImagePages from "./ImagePages";
import type { Edition } from "@/types";

// react-pdf needs DOMMatrix, so it cannot render on the server.
const PDFViewer = dynamic(() => import("./PDFViewerInner"), { ssr: false, loading: () => <LoadingState rows={2} /> });

export type PageStory = { id: string; slug: string; title: string; pdfPageNumber: number | null };

const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
const icon = "flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-white/10 disabled:opacity-40";

function Viewer({ edition, stories }: { edition: Edition; stories: PageStory[] }) {
  const searchParams = useSearchParams();
  const [numPages, setNumPages] = useState<number | null>(null);
  const [pageNumber, setPageNumber] = useState(() => Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1));
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const go = useCallback((page: number) => setPageNumber(Math.min(Math.max(page, 1), numPages ?? page)), [numPages]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") go(pageNumber - 1);
      if (e.key === "ArrowRight") go(pageNumber + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, pageNumber]);

  // Older issues only have the PDF; newer ones have page images, so a phone never loads the whole file.
  const fileUrl = getPdfUrl(edition.pdfUrl || `/editions/${edition.slug}/pdf`);
  const Pages = edition.pdfUrl ? PDFViewer : ImagePages;
  const zoomIndex = ZOOMS.indexOf(zoom);
  const onPage = stories.filter((s) => s.pdfPageNumber === pageNumber);
  const issueId = Number(edition.id);
  const previousRead = useRef("");
  const loaded = (page: number) => {
    const key = `${issueId}/${page}`;
    if (key === previousRead.current) return;
    previousRead.current = key;
    track({ metric: "page_read", issueId, page });
  };
  const download = () => track({ metric: "download", issueId });
  const share = () => {
    track({ metric: "share_click", target: "issue", id: issueId, channel: "whatsapp" });
    const url = `${location.origin}${location.pathname}?page=${pageNumber}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, "_blank", "noreferrer");
  };

  return (
    <main className="on-dark flex min-h-dvh flex-col bg-charcoal text-white lg:h-dvh lg:overflow-hidden">
      <AnalyticsView issueId={issueId} />
      <div className="flex flex-wrap items-center gap-2 border-b border-white/20 px-2 py-2">
        <Link href="/archive" aria-label="पुराने समाचार पत्र पर लौटें" className={icon}>
          <ArrowLeft aria-hidden />
        </Link>
        <h1 className="min-w-0 flex-1 font-heading text-headline-list">{issueRange(edition)}</h1>
        <div className="hidden items-center md:flex">
          <button type="button" className={icon} disabled={zoomIndex === 0} onClick={() => setZoom(ZOOMS[zoomIndex - 1])} aria-label="छोटा करें">
            <Minus aria-hidden />
          </button>
          <span className="w-14 text-center tabular-nums">{zoom * 100}%</span>
          <button type="button" className={icon} disabled={zoomIndex === ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[zoomIndex + 1])} aria-label="बड़ा करें">
            <Plus aria-hidden />
          </button>
          <button type="button" className={icon} onClick={() => document.documentElement.requestFullscreen?.()} aria-label="पूरी स्क्रीन">
            <Maximize aria-hidden />
          </button>
        </div>
        <button type="button" className={icon} onClick={share} aria-label="WhatsApp पर भेजें">
          <Share2 aria-hidden />
        </button>
        <a href={fileUrl} onClick={download} target="_blank" rel="noreferrer" className={icon} aria-label="PDF डाउनलोड करें">
          <Download aria-hidden />
        </a>
      </div>

      {error ? (
        <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="font-heading text-section">यह पन्ना नहीं खुल सका</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button
              onClick={() => {
                setError(false);
                setAttempt((n) => n + 1);
              }}
            >
              फिर कोशिश करें
            </Button>
            <a href={fileUrl} onClick={download} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
              PDF डाउनलोड करें
            </a>
          </div>
        </div>
      ) : (
        <Pages
          key={attempt}
          fileUrl={fileUrl}
          slug={edition.slug}
          count={pageCount(edition)}
          pageNumber={pageNumber}
          zoom={zoom}
          onSelectPage={go}
          onLoadSuccess={(n) => {
            setNumPages(n);
            setPageNumber((p) => Math.min(p, n));
          }}
          onLoadError={() => setError(true)}
          onPageReady={loaded}
          aside={
            <section aria-label={`पृष्ठ ${pageNumber} की खबरें`} className="w-full bg-paper p-4 text-charcoal lg:w-72 lg:shrink-0 lg:overflow-y-auto">
              <h2 className="border-b-2 border-newspaper-red pb-1 font-heading text-headline-list">पृष्ठ {pageNumber} की खबरें</h2>
              {onPage.length ? (
                <ol className="divide-y divide-border">
                  {onPage.map((s) => (
                    <li key={s.id}>
                      <Link href={`/articles/${s.slug}`} className="flex min-h-11 items-center py-2 font-heading underline-offset-4 hover:underline">
                        {s.title}
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-2 text-muted">इस पन्ने की कोई खबर अलग से नहीं जोड़ी गई है।</p>
              )}
            </section>
          }
        />
      )}

      <div className="sticky bottom-0 flex items-center justify-center gap-4 border-t border-white/20 bg-charcoal py-2">
        <button type="button" className={icon} disabled={pageNumber <= 1} onClick={() => go(pageNumber - 1)} aria-label="पिछला पन्ना">
          <ChevronLeft aria-hidden />
        </button>
        <span aria-live="polite" className="tabular-nums">
          {pageNumber} / {numPages ?? "…"}
        </span>
        <button type="button" className={icon} disabled={!numPages || pageNumber >= numPages} onClick={() => go(pageNumber + 1)} aria-label="अगला पन्ना">
          <ChevronRight aria-hidden />
        </button>
      </div>
    </main>
  );
}

export default function EpaperViewerClient(props: { edition: Edition; stories: PageStory[] }) {
  return (
    <Suspense fallback={<LoadingState />}>
      <Viewer {...props} />
    </Suspense>
  );
}
