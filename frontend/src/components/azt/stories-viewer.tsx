"use client";

import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import Link from "next/link";
import { Dialog as RadixDialog } from "radix-ui";
import { useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { getImageUrl } from "@/lib/api";
import { storyPath } from "@/lib/metadata";
import { publicFont } from "@/lib/public-font";
import { ReaderImage } from "./reader-image";

export type StorySlide = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  featuredImage: string;
  imageAlt?: string | null;
};

const seenKey = "azt-stories-seen";
const empty = () => "";

function subscribeSeen(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(seenKey, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(seenKey, notify);
  };
}

function readSeen() {
  try { return localStorage.getItem(seenKey) ?? ""; } catch { return ""; }
}

function subscribeVisibility(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
}

export function StoriesViewer({ stories }: { stories: StorySlide[] }) {
  const [index, setIndex] = useState(-1);
  const [seenHere, setSeenHere] = useState<string[]>([]);
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const [reading, setReading] = useState(false);
  const [hovering, setHovering] = useState(false);
  const trigger = useRef<HTMLAnchorElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; time: number }>(null);
  const suppressClick = useRef(false);
  const saved = useSyncExternalStore(subscribeSeen, readSeen, empty);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const seen = new Set([...saved.split(","), ...seenHere]);
  const story = stories[index];
  const paused = stopped || held || reading || hovering || hidden;

  function show(next: number) {
    setIndex(next);
    const id = stories[next].id;
    if (seen.has(id)) return;
    setSeenHere((ids) => [...ids, id]);
    try {
      const ids = [...new Set([...readSeen().split(",").filter(Boolean), id])];
      localStorage.setItem(seenKey, ids.slice(-150).join(","));
      window.dispatchEvent(new Event(seenKey));
    } catch {}
  }

  function dismiss() {
    setIndex(-1);
    setStopped(false);
    setHeld(false);
    setReading(false);
    setHovering(false);
    gesture.current = null;
  }

  function step(direction: number) {
    if (index < 0) return;
    const next = index + direction;
    if (next === stories.length) dismiss();
    else if (next >= 0) show(next);
  }

  function startGesture(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    suppressClick.current = false;
    setHeld(true);
    (event.target as Element).closest("button")?.setPointerCapture(event.pointerId);
  }

  function endGesture(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    gesture.current = null;
    setHeld(false);
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    const swipe = Math.abs(x) > 40 && Math.abs(x) > Math.abs(y);
    suppressClick.current = swipe || Math.abs(y) > 24 || event.timeStamp - start.time > 300;
    if (swipe) step(x < 0 ? 1 : -1);
  }

  function cancelGesture(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    suppressClick.current = true;
    setHeld(false);
  }

  return <Dialog open={!!story} onOpenChange={(open) => { if (!open) dismiss(); }}>
    <section className="public-story-strip page-wrap" aria-label="Stories">
      <h2 lang="en">Stories</h2>
      <ul>
        {stories.map((slide, i) => <li key={slide.id}>
          <Link href={storyPath(slide.slug)} prefetch={false} aria-haspopup="dialog" data-seen={seen.has(slide.id)}
            aria-label={seen.has(slide.id) ? `${slide.title} (देख चुके हैं)` : slide.title}
            onClick={(event) => {
              if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) return;
              event.preventDefault();
              trigger.current = event.currentTarget;
              show(i);
            }}>
            <span className="public-story-ring">
              <ReaderImage src={getImageUrl(slide.featuredImage)} alt="" width={96} height={96} loading="lazy" />
            </span>
            <span><span className="line-clamp-2">{slide.title}</span></span>
          </Link>
        </li>)}
      </ul>
    </section>
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="public-viewer-overlay" />
      <RadixDialog.Content className={`public-viewer ${publicFont.variable}`} aria-describedby={undefined}
        onOpenAutoFocus={(event) => { event.preventDefault(); close.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          if (!event.repeat) step(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        <RadixDialog.Title className="sr-only" lang="en">Stories</RadixDialog.Title>
        {story && <div className="public-viewer-panel" data-paused={paused}>
          <div className="public-viewer-top">
            <div className="public-viewer-tracks" aria-hidden>
              {stories.map(({ id }, i) => <span key={id} data-state={i === index ? "current" : i < index ? "past" : "upcoming"}>
                <i onAnimationEnd={() => {
                  if (i === index && i < stories.length - 1 && !paused) step(1);
                }} />
              </span>)}
            </div>
            <div className="public-viewer-controls">
              {stories.length > 1 && <button type="button" className="public-icon public-viewer-pause"
                aria-label={stopped ? "खबरें चलाएँ" : "खबरें रोकें"} onClick={() => setStopped(!stopped)}>
                {stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
              </button>}
              <DialogClose ref={close} aria-label="बंद करें" className="public-icon"><X aria-hidden /></DialogClose>
            </div>
          </div>
          <div className="public-viewer-media" onPointerDown={startGesture} onPointerUp={endGesture}
            onPointerCancel={cancelGesture} onLostPointerCapture={cancelGesture}
            onClickCapture={(event) => {
              if (event.detail > 0 && suppressClick.current) {
                event.preventDefault();
                event.stopPropagation();
              }
              suppressClick.current = false;
            }}>
            <ReaderImage key={story.id} src={getImageUrl(story.featuredImage)} alt={story.imageAlt ?? ""} width={900} height={700} />
            <div className="public-viewer-tap">
              <button type="button" aria-label="पिछली खबर" aria-disabled={index === 0} onClick={() => step(-1)}>
                <ChevronLeft aria-hidden />
              </button>
              <button type="button" aria-label={index === stories.length - 1 ? "बंद करें" : "अगली खबर"} onClick={() => step(1)}>
                {index === stories.length - 1 ? <X aria-hidden /> : <ChevronRight aria-hidden />}
              </button>
            </div>
          </div>
          <div className="public-viewer-copy" onFocus={() => setReading(true)} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setReading(false);
          }} onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovering(true); }}
            onPointerLeave={() => setHovering(false)}>
            <h2 aria-live="polite" aria-atomic="true">
              <span className="sr-only">खबर {index + 1} / {stories.length}। </span>{story.title}
            </h2>
            {story.excerpt && <p>{story.excerpt}</p>}
            <Link className="public-button" href={storyPath(story.slug)} onNavigate={() => { trigger.current = null; dismiss(); }}>
              पूरी खबर पढ़ें <span aria-hidden>→</span>
            </Link>
          </div>
        </div>}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </Dialog>;
}
