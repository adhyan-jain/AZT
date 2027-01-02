"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useId, useState, useSyncExternalStore, type CSSProperties } from "react";
import { getImageUrl } from "@/lib/api";
import { storyPath } from "@/lib/metadata";
import { ActiveIndicator } from "./active-indicator";
import { ReaderImage } from "./reader-image";
import { StoryCard, storyKicker, type StoryCardData } from "./story-item";

const palette = ["#c01010", "#2a2120", "#00743a", "#5c1a14", "#99320f"];
const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeMotion(callback: () => void) {
  const query = matchMedia(motionQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function TopStories({ stories, title, reader = false }: { stories: StoryCardData[]; title: string; reader?: boolean }) {
  const [active, setActive] = useState(0);
  const [previous, setPrevious] = useState<number>();
  const [stopped, setStopped] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduce = useSyncExternalStore(subscribeMotion, () => matchMedia(motionQuery).matches, () => false);
  const paused = stopped || hovered || focused || reduce;
  const article = stories[active];
  const oldImage = previous === undefined ? undefined : stories[previous].featuredImage;
  const kicker = storyKicker(article);

  function show(index: number) {
    if (index === active) return;
    setPrevious(active);
    setActive(index);
  }

  return <section className="public-carousel" aria-label={title} data-paused={paused}
    onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="public-stage" data-no-image={!article.featuredImage}
      style={{ "--stage-color": palette[active % palette.length] } as CSSProperties}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}>
      <Link href={storyPath(article.id)} className="public-stage-copy">
        {reader && kicker && <p className="public-stage-kicker">{kicker}</p>}
        <div key={article.id}><h2>{article.title}</h2></div>
        {article.excerpt && <p key={`excerpt-${article.id}`} className="line-clamp-4">{article.excerpt}</p>}
      </Link>
      {article.featuredImage && <div className="public-stage-visual">
        {/* eslint-disable-next-line @next/next/no-img-element -- media hosts are deployment config */}
        {!reader && oldImage && <img src={getImageUrl(oldImage)} alt="" aria-hidden />}
        <ReaderImage key={article.id} src={getImageUrl(article.featuredImage)} alt={article.imageAlt ?? ""}
          width={1200} height={800} fetchPriority={active === 0 ? "high" : "auto"} className="public-stage-image" />
        <Link href={storyPath(article.id)} aria-label={article.title} tabIndex={-1} aria-hidden className="absolute inset-0" />
      </div>}
      {stories.length > 1 && [-1, 1].map((by) => <button key={by} type="button" className="public-stage-arrow" data-side={by < 0 ? "previous" : "next"}
        aria-label={by < 0 ? "Previous story" : "Next story"} onClick={() => show((active + by + stories.length) % stories.length)}>
        {by < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
      </button>)}
    </div>
    {stories.length > 1 && <div className="page-wrap public-stage-picker" style={{ "--slide-count": stories.length } as CSSProperties}>
      {!reduce && <button type="button" className="public-icon public-stage-pause" aria-label={stopped ? "Play stories" : "Pause stories"} onClick={() => setStopped(!stopped)}>
        {stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
      </button>}
      {stories.map((story, index) => <button key={story.id} type="button" aria-current={index === active ? "true" : undefined}
        aria-label={story.title} onClick={() => show(index)}>
        <span>{story.title}</span>
        {index === active && <i aria-hidden onAnimationEnd={() => { if (!paused) show((index + 1) % stories.length); }} />}
      </button>)}
    </div>}
  </section>;
}

export function CommunityStories({ stories, options, reader = false }: { stories: StoryCardData[]; options: { label: string; value: string }[]; reader?: boolean }) {
  const indicator = useId();
  const [selected, setSelected] = useState("");
  const shown = selected
    ? stories.filter((story) => story.communities?.some(({ slug }) => slug === selected))
    : stories;

  return <>
    {options.length > 0 && <div className="public-community-tabs mb-5" role="group" aria-label="Community">
      {[{ label: "All", value: "" }, ...options].map(({ label, value }) => <button key={value} type="button" aria-pressed={selected === value}
        onClick={() => setSelected(value)} lang="en">{label}{reader && selected === value && <ActiveIndicator group={indicator} />}</button>)}
    </div>}
    <ul key={selected} className="public-community-grid">
      {shown.map((story, index) => <li key={story.id}><StoryCard article={story} deck={index === 0} /></li>)}
    </ul>
  </>;
}

export function DelhiPanels({ stories, reader = false }: { stories: StoryCardData[]; reader?: boolean }) {
  const [active, setActive] = useState(0);
  const [touchStart, setTouchStart] = useState<number>();
  return <div className="public-panels">
    {stories.map((story, i) => <Link key={story.id} data-active={active === i} href={storyPath(story.id)}
      onFocus={reader ? undefined : () => setActive(i)}
      onPointerEnter={reader ? undefined : (event) => { if (event.pointerType === "mouse") setActive(i); }}
      onPointerDown={reader ? undefined : (event) => { setTouchStart(event.pointerType === "touch" && active !== i ? i : undefined); }}
      onClick={reader ? undefined : (event) => {
        if (event.detail > 0 && touchStart === i) event.preventDefault();
        setTouchStart(undefined);
        setActive(i);
      }}>
      {story.featuredImage && (
        // eslint-disable-next-line @next/next/no-img-element -- media hosts are deployment config
        <img src={getImageUrl(story.featuredImage)} alt={story.imageAlt ?? ""} loading="lazy" />
      )}
      <span aria-hidden>{storyKicker(story) ?? story.title}</span>
      <h3>{story.title}</h3>
    </Link>)}
  </div>;
}
