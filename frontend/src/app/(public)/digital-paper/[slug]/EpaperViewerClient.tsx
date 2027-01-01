"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Download, Maximize, Minus, Plus, Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import AnalyticsView from "@/components/azt/analytics-view";
import { track } from "@/lib/analytics";
import { LoadingState } from "@/components/azt/messages";
import Highlight from "@/components/azt/highlight";
import { Button } from "@/components/ui/button";
import { getPdfUrl } from "@/lib/api";
import { issueRange, pageCount } from "@/lib/issues";
import { readHighlights, resultHref } from "@/lib/search-highlight";
import type { Edition } from "@/types";
import ImagePages from "./ImagePages";
import IssueSearch from "./IssueSearch";
import ReaderText from "./ReaderText";
import { clampZoom, usePageGestures, type ViewerMode } from "./reader-view";

const PDFViewer = dynamic(() => import("./PDFViewerInner"), { ssr: false, loading: () => <LoadingState rows={2} /> });

export type PageStory = {
  id: string; slug: string; title: string; pdfPageNumber: number | null;
  pageLinks?: { pageNumber: number; regions: unknown }[];
};
const icon = "public-icon disabled:opacity-40";

function PageEntry({ page, count, go }: { page: number; count: number | null; go: (page: number) => void }) {
  const [value, setValue] = useState(String(page));
  return <form className="flex items-center gap-2" onSubmit={(event) => {
    event.preventDefault();
    const next = Math.trunc(Number(value));
    if (next > 0) go(next);
  }}>
    <label className="flex items-center gap-2">पन्ना
      <input name="page" type="number" inputMode="numeric" min={1} max={count ?? undefined} required value={value}
        className="min-h-11 w-20 rounded-control border border-control bg-paper px-2 text-charcoal" onChange={(event) => setValue(event.target.value)} />
    </label>
    <button type="submit" className="min-h-11 min-w-11 rounded-control px-2 underline">जाएँ</button>
  </form>;
}

function Viewer({ edition, stories }: { edition: Edition; stories: PageStory[] }) {
  const query = useSearchParams();
  const router = useRouter();
  const [numPages, setNumPages] = useState<number | null>(pageCount(edition) || null);
  const [page, setPage] = useState(() => Math.min(pageCount(edition) || Number.MAX_SAFE_INTEGER, Math.max(1, parseInt(query.get("page") ?? "", 10) || 1)));
  const [zoom, setZoom] = useState(() => clampZoom(Number(query.get("zoom")) || 1));
  const [rotation, setRotation] = useState(() => [90, 180, 270].includes(Number(query.get("rotate"))) ? Number(query.get("rotate")) : 0);
  const [spread, setSpread] = useState(() => query.get("spread") === "1");
  const [animate, setAnimate] = useState(() => query.get("turn") !== "0");
  const [fit, setFit] = useState(() => query.get("fit") === "1");
  const [terms, setTerms] = useState(() => readHighlights(query.get("highlight")));
  const [mode, setMode] = useState<ViewerMode>(() => query.get("view") === "low" ? "low" : query.get("view") === "text" || !query.has("view") && terms.length && query.has("page") ? "text" : "image");
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState(false);
  const [message, setMessage] = useState("");
  const reader = useRef<HTMLDivElement>(null);

  const go = useCallback((next: number) => {
    setPage(Math.min(Math.max(next, 1), numPages ?? next));
  }, [numPages]);
  const gesture = usePageGestures(zoom, setZoom, (by) => go(page + by));
  const fileUrl = getPdfUrl(edition.pdfUrl || `/editions/${encodeURIComponent(edition.slug)}/pdf`);
  const Pages = edition.pdfUrl ? PDFViewer : ImagePages;
  const onPage = stories.filter((story) => story.pageLinks?.some((link) => link.pageNumber === page) || story.pdfPageNumber === page);
  const printLabel = edition.pages?.find((item) => item.pageNumber === page)?.printLabel;
  const view = new URLSearchParams({ page: String(page), zoom: String(zoom) });
  if (rotation) view.set("rotate", String(rotation));
  if (spread) view.set("spread", "1");
  if (!animate) view.set("turn", "0");
  if (fit) view.set("fit", "1");
  if (mode !== "image" || terms.length) view.set("view", mode);
  if (terms.length) view.set("highlight", terms.join("\n"));
  const href = `/digital-paper/${encodeURIComponent(edition.slug)}?${view}`;

  useEffect(() => {
    if (location.pathname + location.search !== href) window.history.replaceState(null, "", href);
  }, [href]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof HTMLElement)
        || event.target.closest("input, textarea, button, a, select, summary, [contenteditable], [role=dialog], [role=menu]")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        go(page + (event.key === "ArrowLeft" ? -1 : 1));
      }
    }
    const changed = () => setScreen(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", changed);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", changed); };
  }, [go, page]);

  const issueId = Number(edition.id);
  const previousRead = useRef("");
  const pageReady = (ready: number) => {
    const key = `${issueId}/${ready}`;
    if (key === previousRead.current) return;
    previousRead.current = key;
    track({ metric: "page_read", issueId, page: ready });
  };

  async function share() {
    const url = new URL(`?page=${page}`, location.href).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: edition.title, url });
        track({ metric: "share_click", target: "issue", id: issueId, channel: "native" });
      }
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        track({ metric: "share_click", target: "issue", id: issueId, channel: "copy" });
        setMessage("पन्ने का लिंक कॉपी हो गया।");
      } else setMessage(url);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setMessage(url);
    }
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (reader.current?.requestFullscreen) await reader.current.requestFullscreen();
      else setMessage("इस ब्राउज़र में पूरी स्क्रीन उपलब्ध नहीं है।");
    } catch {
      setMessage("पूरी स्क्रीन नहीं खुली।");
    }
  }

  const storyHref = (slug: string) => resultHref(`/articles/${encodeURIComponent(slug)}?${new URLSearchParams({ paper: href })}`, terms);
  const aside = <section aria-label={`पन्ना ${printLabel ?? page} की खबरें`} className="public-paper-stories w-full bg-paper p-4 text-charcoal">
    <h2 className="border-b border-border pb-1 text-headline-list font-bold" lang="en">Stories on Page {printLabel ?? page}</h2>
    {onPage.length ? <ol className="divide-y divide-border">{onPage.map((story) => <li key={story.id}>
      <Link href={storyHref(story.slug)} className="flex min-h-11 items-center py-2 font-heading underline-offset-4 hover:underline">{story.title}</Link>
    </li>)}</ol> : <p className="py-2 text-muted">इस पन्ने की कोई खबर अलग से उपलब्ध नहीं है।</p>}
  </section>;

  return <div ref={reader} className="page-wrap public-page public-reader">
    <AnalyticsView issueId={issueId} />
    <Link href="/archive" className="inline-flex min-h-11 items-center gap-2 font-bold text-newspaper-red hover:underline" lang="en">
      <ArrowLeft aria-hidden size={18} /> Past Papers
    </Link>
    <h1><Highlight text={issueRange(edition)} terms={terms} /></h1>
    <div className="public-reader-controls">
      <Button className="public-button" disabled={page <= 1} onClick={() => go(page - 1)} aria-label="पिछला पन्ना"><ChevronLeft aria-hidden /></Button>
      <span role="status" className="text-center font-bold tabular-nums">पन्ना {printLabel ?? page}{numPages ? ` / ${numPages}` : ""}</span>
      <Button className="public-button" disabled={!numPages || page >= numPages} onClick={() => go(page + 1)} aria-label="अगला पन्ना"><ChevronRight aria-hidden /></Button>
      <Button className="public-button public-reader-zoom" variant="secondary" onClick={() => setZoom(zoom > 1 ? 1 : 1.5)}>{zoom > 1 ? "छोटा करें" : "बड़ा करें"}</Button>
      <a href={fileUrl} onClick={() => track({ metric: "download", issueId })} target="_blank" rel="noreferrer"
        className="public-button public-button-outline public-reader-download"><Download aria-hidden size={18} /> PDF डाउनलोड करें</a>
    </div>
    {message && <p role="status" className="break-all px-3">{message}</p>}
    {!!terms.length && mode !== "text" && <section className="space-y-1 border-b border-border px-3 py-2">
      {issueRange(edition) !== edition.title && <p><Highlight text={edition.title} terms={terms} /></p>}
      {edition.description && <p className="line-clamp-2"><Highlight text={edition.description} terms={terms} /></p>}
    </section>}
    <IssueSearch slug={edition.slug} legacy={!!edition.pdfUrl} readerHref={href} onPage={(next, found) => { go(next); setTerms(found); setMode("text"); }} />
    <details className="border-b border-border px-3">
      <summary className="flex min-h-11 cursor-pointer items-center">पढ़ने के विकल्प</summary>
      <div className="flex flex-wrap items-center gap-2 pb-2">
        <PageEntry key={page} page={page} count={numPages} go={go} />
        <button type="button" className={icon} onClick={() => void fullscreen()} aria-label={screen ? "पूरी स्क्रीन बंद करें" : "पूरी स्क्रीन"}><Maximize aria-hidden /></button>
        <button type="button" className={icon} onClick={() => void share()} aria-label="पन्ना साझा करें"><Share2 aria-hidden /></button>
        <button type="button" className={icon} disabled={zoom <= 0.5} onClick={() => setZoom(clampZoom(zoom - 0.25))} aria-label="छोटा करें"><Minus aria-hidden /></button>
        <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" className={icon} disabled={zoom >= 3} onClick={() => setZoom(clampZoom(zoom + 0.25))} aria-label="बड़ा करें"><Plus aria-hidden /></button>
        <Button variant={fit ? "primary" : "secondary"} aria-pressed={fit} onClick={() => { setFit(!fit); setZoom(1); }}>पूरी चौड़ाई</Button>
        <Button variant="secondary" onClick={() => setRotation((angle) => (angle + 90) % 360)}>पन्ना घुमाएँ</Button>
        <Button className="hidden lg:inline-flex" variant={spread ? "primary" : "secondary"} aria-pressed={spread} onClick={() => setSpread(!spread)}>दो पन्ने</Button>
        <Button variant={animate ? "primary" : "secondary"} aria-pressed={animate} onClick={() => setAnimate(!animate)}>पन्ना पलटने का असर</Button>
        <Button variant={mode === "image" ? "primary" : "secondary"} aria-pressed={mode === "image"} onClick={() => setMode("image")}>पन्ने की तस्वीर</Button>
        <Button variant={mode === "low" ? "primary" : "secondary"} aria-pressed={mode === "low"} onClick={() => setMode("low")}>कम डेटा</Button>
        <Button variant={mode === "text" ? "primary" : "secondary"} aria-pressed={mode === "text"} onClick={() => setMode("text")}>पाठ पढ़ें</Button>
      </div>
    </details>

    {mode === "text" || mode === "low" && edition.pdfUrl ? <ReaderText key={page} slug={edition.slug} page={page} terms={terms} stories={aside} onPageReady={pageReady} /> : error ? (
      <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-heading text-section">यह पन्ना नहीं खुला</p>
        <Button onClick={() => { setError(false); setAttempt((n) => n + 1); }}>फिर कोशिश करें</Button>
        <Button variant="secondary" onClick={() => setMode("text")}>पाठ पढ़ें</Button>
      </div>
    ) : <Pages key={attempt} fileUrl={fileUrl} slug={edition.slug} count={pageCount(edition)} pageNumber={page}
      zoom={zoom} rotation={rotation} fit={fit} spread={spread} animate={animate} low={mode === "low"} gesture={gesture}
      stories={stories} openStory={(slug) => router.push(storyHref(slug))}
      onSelectPage={go} onLoadSuccess={(n) => { setNumPages(n); setPage((p) => Math.min(p, n)); }}
      onLoadError={() => setError(true)} onPageReady={pageReady} aside={aside} />}

  </div>;
}

export default function EpaperViewerClient(props: { edition: Edition; stories: PageStory[] }) {
  return <Suspense fallback={<LoadingState />}><Viewer {...props} /></Suspense>;
}
