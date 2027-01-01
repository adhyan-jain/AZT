"use client";

import { ChevronLeft, ChevronRight, Pause, Play, X, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Dialog as RadixDialog } from "radix-ui";
import { useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { getImageUrl } from "@/lib/api";
import { storyPath } from "@/lib/metadata";
import { publicFont } from "@/lib/public-font";
import { ReaderImage } from "./reader-image";

type StorySlide = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  featuredImage: string;
  imageAlt?: string | null;
};

type StoryGroup = { label: string; cover: string; stories: StorySlide[] };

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

export function StoriesViewer({ groups, container }: { groups: StoryGroup[]; container?: HTMLElement }) {
  const [position, setPosition] = useState<{ groupIndex: number; index: number } | null>(null);
  const [seenHere, setSeenHere] = useState<string[]>([]);
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const [reading, setReading] = useState(false);
  const [hovering, setHovering] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; time: number }>(null);
  const suppressClick = useRef(false);
  const saved = useSyncExternalStore(subscribeSeen, readSeen, empty);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const seen = new Set([...(container ? [] : saved.split(",")), ...seenHere]);
  const { groupIndex, index } = position ?? { groupIndex: -1, index: -1 };
  const group = groups[groupIndex];
  const story = group?.stories[index];
  const atStart = groupIndex === 0 && index === 0;
  const atEnd = !!group && groupIndex === groups.length - 1 && index === group.stories.length - 1;
  const paused = stopped || held || reading || hovering || hidden;

  function show(groupIndex: number, index: number) {
    setPosition({ groupIndex, index });
    const id = groups[groupIndex].stories[index].id;
    if (seen.has(id)) return;
    setSeenHere((ids) => [...ids, id]);
    if (container) return;
    try {
      const ids = [...new Set([...readSeen().split(",").filter(Boolean), id])];
      localStorage.setItem(seenKey, ids.slice(-300).join(","));
      window.dispatchEvent(new Event(seenKey));
    } catch {}
  }

  function dismiss() {
    setPosition(null);
    setStopped(false);
    setHeld(false);
    setReading(false);
    setHovering(false);
    gesture.current = null;
  }

  function step(direction: -1 | 1) {
    if (!group) return;
    const next = index + direction;
    if (next < 0) {
      if (!atStart) show(groupIndex - 1, groups[groupIndex - 1].stories.length - 1);
    } else if (next < group.stories.length) {
      show(groupIndex, next);
    } else if (atEnd) {
      dismiss();
    } else {
      show(groupIndex + 1, 0);
    }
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
        {groups.map(({ label, cover, stories }, i) => {
          const firstUnseen = stories.findIndex(({ id }) => !seen.has(id));
          const allSeen = firstUnseen === -1;
          return <li key={label}>
            <button type="button" aria-haspopup="dialog" data-seen={allSeen}
              aria-label={allSeen ? `${label} (seen)` : label}
              onClick={(event) => {
                trigger.current = event.currentTarget;
                show(i, allSeen ? 0 : firstUnseen);
              }}>
              <span className="public-story-ring">
                <ReaderImage src={getImageUrl(cover)} alt="" width={96} height={96} loading="lazy" />
              </span>
              <span className="w-full min-w-0">{label}</span>
            </button>
          </li>;
        })}
      </ul>
    </section>
    <RadixDialog.Portal container={container}>
      <RadixDialog.Overlay className="public-viewer-overlay" />
      <RadixDialog.Content className={`public-viewer ${publicFont.variable}`} aria-describedby={undefined}
        onOpenAutoFocus={(event) => { event.preventDefault(); close.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          if (!event.repeat) step(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        {story && <div className="public-viewer-panel" data-paused={paused}>
          <div className="public-viewer-top">
            <div className="public-viewer-tracks" key={group.label} aria-hidden>
              {group.stories.map(({ id }, i) => <span key={id} data-state={i === index ? "current" : i < index ? "past" : "upcoming"}>
                <i onAnimationEnd={() => {
                  if (i === index && !paused) step(1);
                }} />
              </span>)}
            </div>
            <div className="public-viewer-controls">
              <RadixDialog.Title className="mr-auto font-bold">{group.label}</RadixDialog.Title>
              <button type="button" className="public-icon public-viewer-pause"
                aria-label={stopped ? "Play stories" : "Pause stories"} onClick={() => setStopped(!stopped)}>
                {stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
              </button>
              <DialogClose ref={close} aria-label="Close" className="public-icon"><X aria-hidden /></DialogClose>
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
              <button type="button" aria-label="Previous story" aria-disabled={atStart} onClick={() => step(-1)}>
                <ChevronLeft aria-hidden />
              </button>
              <button type="button" aria-label={atEnd ? "Close" : "Next story"} onClick={() => step(1)}>
                {atEnd ? <X aria-hidden /> : <ChevronRight aria-hidden />}
              </button>
            </div>
          </div>
          <div className="public-viewer-copy" onFocus={() => setReading(true)} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setReading(false);
          }} onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovering(true); }}
            onPointerLeave={() => setHovering(false)}>
            <h2 aria-live="polite" aria-atomic="true">
              <span className="sr-only">{group.label}. Story {index + 1} of {group.stories.length}. </span>{story.title}
            </h2>
            {story.excerpt && <p>{story.excerpt}</p>}
            <Link className="public-button" href={storyPath(story.id)} onNavigate={() => { trigger.current = null; dismiss(); }}>
              Read full story <ArrowRight aria-hidden size={16} />
            </Link>
          </div>
        </div>}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </Dialog>;
}
