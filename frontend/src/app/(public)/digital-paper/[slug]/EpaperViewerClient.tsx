"use client";

import { storyPath } from "@/lib/metadata";
import { ArrowLeft, BookOpen, Download, Maximize, Minus, Plus, RotateCw, Share2 } from "lucide-react";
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
import { useAuth } from "@/lib/auth";
import { loginPath } from "@/lib/next-path";
import { issueRange, pageCount } from "@/lib/issues";
import { readHighlights, resultHref } from "@/lib/search-highlight";
import type { Edition } from "@/types";
import EditionNav, { type EditionLink } from "./EditionNav";
import ImagePages from "./ImagePages";
import { clampZoom, usePageGestures, useSpread } from "./reader-view";

const PDFViewer = dynamic(() => import("./PDFViewerInner"), { ssr: false, loading: () => <LoadingState rows={2} /> });

export type PageStory = {
  id: string; slug: string; title: string; pdfPageNumber: number | null;
  pageLinks?: { pageNumber: number; regions: unknown }[];
};
const icon = "public-icon disabled:opacity-40";

function Viewer({ edition, stories, editions }: { edition: Edition; stories: PageStory[]; editions: EditionLink[] }) {
  const query = useSearchParams();
  const router = useRouter();
  const [numPages, setNumPages] = useState<number | null>(pageCount(edition) || null);
  const [page, setPage] = useState(() => Math.min(pageCount(edition) || Number.MAX_SAFE_INTEGER, Math.max(1, parseInt(query.get("page") ?? "", 10) || 1)));
  const [zoom, setZoom] = useState(() => clampZoom(Number(query.get("zoom")) || 1));
  const [rotation, setRotation] = useState(() => [90, 180, 270].includes(Number(query.get("rotate"))) ? Number(query.get("rotate")) : 0);
  const [spread, setSpread] = useState(() => query.get("spread") === "1");
  const [terms] = useState(() => readHighlights(query.get("highlight")));
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The fullscreen element, so the edition list can open inside it.
  const [screen, setScreen] = useState<HTMLElement>();
  const [message, setMessage] = useState("");
  const reader = useRef<HTMLDivElement>(null);

  const go = useCallback((next: number) => {
    setPage(Math.min(Math.max(next, 1), numPages ?? next));
  }, [numPages]);
  // Two-page view turns both pages at once.
  const step = useSpread(spread) ? 2 : 1;
  const gesture = usePageGestures(zoom, setZoom, (by) => { if (by < 0 || !numPages || page + step <= numPages) go(page + by * step); });
  const fileUrl = getPdfUrl(edition.pdfUrl || `/editions/${encodeURIComponent(edition.slug)}/pdf`);
  const Pages = edition.pdfUrl ? PDFViewer : ImagePages;
  const labelOf = (n: number) => edition.pages?.find((item) => item.pageNumber === n)?.printLabel ?? n;
  const printLabel = labelOf(page);
  const view = new URLSearchParams({ page: String(page), zoom: String(zoom) });
  if (rotation) view.set("rotate", String(rotation));
  if (spread) view.set("spread", "1");
  if (terms.length) view.set("highlight", terms.join("\n"));
  const href = `/digital-paper/${encodeURIComponent(edition.slug)}?${view}`;
  const { user } = useAuth();

  // Fetched here, not opened as a link, so a refusal shows as a message instead of raw data.
  async function download() {
    // Older issues are a file on public storage, which cannot be fetched from here.
    if (edition.pdfUrl) return void window.open(fileUrl, "_blank", "noreferrer");
    setMessage("Preparing your download…");
    const response = await fetch(fileUrl, { credentials: "include" }).catch(() => null);
    if (!response?.ok) {
      setMessage(response?.status === 429 ? "One paper a minute, please. Try again shortly."
        : response?.status === 401 ? "Please sign in again to download." : "Could not download the paper right now.");
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    Object.assign(document.createElement("a"), { href: url, download: `${edition.slug}.pdf` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    track({ metric: "download", issueId });
    setMessage("");
  }

  useEffect(() => {
    if (location.pathname + location.search !== href) window.history.replaceState(null, "", href);
  }, [href]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof HTMLElement)
        || event.target.closest("input, textarea, button, a, select, summary, [contenteditable], [role=dialog], [role=menu]")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        if (event.key === "ArrowLeft") go(page - step);
        else if (!numPages || page + step <= numPages) go(page + step);
      }
    }
    const changed = () => setScreen((document.fullscreenElement as HTMLElement | null) ?? undefined);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", changed);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", changed); };
  }, [go, page, step, numPages]);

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
        setMessage("Page link copied.");
      } else setMessage(url);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setMessage(url);
    }
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (reader.current?.requestFullscreen) await reader.current.requestFullscreen();
      else setMessage("Fullscreen is not available in this browser.");
    } catch {
      setMessage("Could not open fullscreen.");
    }
  }

  const storyHref = (id: number | string) => resultHref(`${storyPath(id)}?${new URLSearchParams({ paper: href })}`, terms);
  const shown = step === 2 ? [page, page + 1] : [page];
  const onPage = stories.filter((story) => shown.some((n) => story.pageLinks?.some((link) => link.pageNumber === n) || story.pdfPageNumber === n));
  // Nothing is shown for a page with no web article, such as a page of advertisements.
  const aside = onPage.length ? <section aria-labelledby="page-stories" className="public-paper-stories w-full bg-paper p-4 text-charcoal">
    <h2 id="page-stories" className="border-b border-border pb-1 text-headline-list font-bold" lang="en">Read as articles</h2>
    <ol className="divide-y divide-border">{onPage.map((story) => <li key={story.id}>
      <Link href={storyHref(story.id)} className="flex min-h-11 items-center py-2 font-heading underline-offset-4 hover:underline">{story.title}</Link>
    </li>)}</ol>
  </section> : null;

  return <div ref={reader} className="page-wrap public-page public-reader public-paper-reader">
    <AnalyticsView issueId={issueId} />
    <div className="public-paper-head">
      <Link href="/archive" className="public-back" lang="en">
        <ArrowLeft aria-hidden size={18} /> Past Papers
      </Link>
      <h1><Highlight text={issueRange(edition)} terms={terms} /></h1>
    </div>
    <div className="public-paper-toolbar">
    <EditionNav editions={editions} current={edition.slug} container={screen} compact />
    <div className="public-reader-controls">
      <span role="status" className="font-bold tabular-nums">Page {printLabel}{step === 2 && numPages && page < numPages ? `–${labelOf(page + 1)}` : ""}{numPages ? ` / ${numPages}` : ""}</span>
      <div className="flex items-center">
        <button type="button" className={icon} disabled={zoom <= 0.5} onClick={() => setZoom(clampZoom(zoom - 0.25))} aria-label="Zoom out"><Minus aria-hidden /></button>
        <span className="w-14 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" className={icon} disabled={zoom >= 3} onClick={() => setZoom(clampZoom(zoom + 0.25))} aria-label="Zoom in"><Plus aria-hidden /></button>
      </div>
      <button type="button" className={`${icon} public-reader-two`} aria-pressed={spread} onClick={() => setSpread(!spread)} aria-label="Two pages" title="Two pages"><BookOpen aria-hidden /></button>
      <button type="button" className={icon} onClick={() => setRotation((angle) => (angle + 90) % 360)} aria-label="Rotate page" title="Rotate page"><RotateCw aria-hidden /></button>
      <button type="button" className={icon} onClick={() => void fullscreen()} aria-label={screen ? "Exit fullscreen" : "Fullscreen"} title="Fullscreen"><Maximize aria-hidden /></button>
      <button type="button" className={icon} onClick={() => void share()} aria-label="Share page" title="Share page"><Share2 aria-hidden /></button>
      {user ? <button type="button" onClick={() => void download()}
        className="public-button public-button-outline public-reader-download"><Download aria-hidden size={18} /> Download PDF</button>
        : <Link href={loginPath("/login", href)} className="public-button public-button-outline public-reader-download"><Download aria-hidden size={18} /> Sign in to Download</Link>}
    </div>
    </div>
    {message && <p role="status" className="break-all px-3">{message}</p>}
    {!!terms.length && <section className="space-y-1 border-b border-border px-3 py-2">
      {issueRange(edition) !== edition.title && <p><Highlight text={edition.title} terms={terms} /></p>}
      {edition.description && <p className="line-clamp-2"><Highlight text={edition.description} terms={terms} /></p>}
    </section>}
    {error ? (
      <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-heading text-section">Could not open this page</p>
        <Button onClick={() => { setError(false); setAttempt((n) => n + 1); }}>Try again</Button>
      </div>
    ) : <Pages key={attempt} fileUrl={fileUrl} slug={edition.slug} count={pageCount(edition)} pageNumber={page}
      zoom={zoom} rotation={rotation} step={step} gesture={gesture}
      stories={stories} openStory={(slug) => router.push(storyHref(slug))}
      onSelectPage={go} onLoadSuccess={(n) => { setNumPages(n); setPage((p) => Math.min(p, n)); }}
      onLoadError={() => setError(true)} onPageReady={pageReady} aside={aside} />}
    <EditionNav editions={editions} current={edition.slug} container={screen} label="Editions, end of page" />
  </div>;
}

export default function EpaperViewerClient(props: { edition: Edition; stories: PageStory[]; editions: EditionLink[] }) {
  return <Suspense fallback={<LoadingState />}><Viewer {...props} /></Suspense>;
}
