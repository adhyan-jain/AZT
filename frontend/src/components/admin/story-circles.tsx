"use client";

import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ReaderImage } from "@/components/azt/reader-image";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/fields";
import { errorStatus, getImageUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { resolveStoryCircles, type StoryCircle } from "@/lib/reader-stories";
import { AssetPicker, AssetThumb, Line, Move, mediaDesk, move, useDesk } from "./site-fields";
import { StoryPicker, type StoryOption } from "./story-picker";

type RowProps = {
  circle: StoryCircle; id: string; index: number; length: number; expanded: boolean;
  errors: Record<string, string>; toggle: () => void; change: (patch: Partial<StoryCircle>) => void;
  onMove: (to: number) => void; remove: () => void;
};

function CircleRow({ circle, id, index, length, expanded, errors, toggle, change, onMove, remove }: RowProps) {
  const { label, hidden, storyIds, cover } = circle;
  const title = label.trim() || "New circle";
  const ids = [...storyIds].sort((a, b) => a - b);
  const { data, error, reload } = useDesk<StoryOption[]>(ids.length ? `/api/articles?limit=15&ids=${ids.join(",")}` : "");
  const image = useDesk<{ name: string }[]>(cover ? `${mediaDesk}?kind=IMAGE&q=${encodeURIComponent(cover)}` : "");
  const unavailableCover = cover && image.data && !image.data.some(({ name }) => name === cover);
  const problem = error || image.error;
  const photo = resolveStoryCircles([{ ...circle, hidden: false, cover: null }], data ?? [])[0]?.cover;
  let status = "";
  if (hidden) status = "यह circle वेबसाइट पर छिपा है।";
  else if (!ids.length) status = "कोई खबर नहीं चुनी गई है, इसलिए यह circle नहीं दिखेगा।";
  else if (problem) status = errorStatus(problem) === 403 ? "आपको यह जानकारी देखने की अनुमति नहीं है।" : "चुनी हुई खबरें या cover image नहीं खुलीं।";
  else if (!data || (cover && !image.data)) status = "चुनी हुई खबरें और फोटो खुल रही हैं…";
  else if (!data.length) status = "चुनी हुई कोई खबर वेबसाइट पर नहीं है, इसलिए यह circle नहीं दिखेगा।";
  else if (unavailableCover) status = photo ? "चुनी हुई cover image उपलब्ध नहीं है। खबर की फोटो दिखेगी।"
    : "Cover image उपलब्ध नहीं है और किसी खबर में फोटो नहीं है, इसलिए यह circle नहीं दिखेगा।";
  else if (!cover && !photo) status = "किसी प्रकाशित खबर में फोटो नहीं है, इसलिए यह circle नहीं दिखेगा।";
  const field = `stories.${index}`;
  const selectionError = Object.keys(errors).some((key) => key === `${field}.storyIds` || key.startsWith(`${field}.storyIds.`));
  return <li>
    <div className="flex flex-wrap items-center gap-2 p-2">
      <button id={id} type="button" aria-expanded={expanded} aria-controls={expanded ? `${id}-body` : undefined} onClick={toggle}
        className="flex min-h-12 min-w-0 flex-1 basis-48 items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-cream-dark">
        <ChevronDown aria-hidden className={cn("size-5 shrink-0", expanded && "rotate-180")} />
        <span className="w-12 shrink-0 overflow-hidden rounded-control" aria-hidden>
          {cover && !unavailableCover ? <AssetThumb asset={{ name: cover, kind: "IMAGE" }} />
            : photo && <ReaderImage src={getImageUrl(photo)} alt="" width={48} height={36} loading="lazy" className="aspect-[4/3] w-full object-cover" />}
        </span>
        <span className="min-w-0">
          <span className="block break-words font-bold">{title}</span>
          <span className="block text-meta text-muted">{storyIds.length} {storyIds.length === 1 ? "story" : "stories"}</span>
        </span>
      </button>
      <div className="ml-auto flex items-center gap-2">
        <Checkbox label={<>Show<span className="sr-only"> {title}</span></>} checked={!hidden} onCheckedChange={(value) => change({ hidden: value !== true })} />
        <Move label={title} index={index} length={length} onMove={onMove} english />
      </div>
    </div>
    {status && <p role="status" className="px-4 pb-2 text-meta text-muted">{status}</p>}
    {!!problem && !hidden && ids.length > 0 && errorStatus(problem) !== 403 && <Button variant="text" onClick={() => {
      if (error) reload();
      if (image.error) image.reload();
    }}>Try again</Button>}
    {expanded && <div id={`${id}-body`} className="space-y-4 border-t border-border p-4">
      <Line label="Circle name" value={label} required maxLength={40} onChange={(event) => change({ label: event.target.value })} error={errors[`${field}.label`]} />
      <StoryPicker ids={storyIds} onChange={(next) => change({ storyIds: next })} circle={{ stories: data, failed: !!error }}
        error={selectionError ? "चुनी हुई खबरें जाँचें।" : undefined} />
      <AssetPicker label="Cover image" value={cover} onChange={(next) => change({ cover: next })} error={errors[`${field}.cover`]} english />
      <p className="text-meta text-muted">Cover image खाली छोड़ने पर चुनी हुई खबरों में से पहली उपलब्ध फोटो दिखेगी।</p>
      <Button variant="danger" onClick={() => {
        if (window.confirm(`क्या आप “${title}” Story circle हटाना चाहते हैं?`)) remove();
      }}>Delete circle</Button>
    </div>}
  </li>;
}

export function StoryCircles({ circles, set, errors }: { circles: StoryCircle[]; set: (circles: StoryCircle[]) => void; errors: Record<string, string> }) {
  const listId = useId();
  const [keys, setKeys] = useState(() => circles.map((_, i) => i));
  const nextKey = useRef(circles.length);
  const [open, setOpen] = useState<number>();
  const focus = (key?: number, name = false) => requestAnimationFrame(() => {
    const id = key === undefined ? `${listId}-add` : `${listId}-${key}`;
    const target = name ? document.getElementById(`${id}-body`)?.querySelector("input") : document.getElementById(id);
    target?.focus();
  });

  return <section aria-labelledby={listId} className="space-y-3 border-b-2 border-charcoal pb-4">
    <h2 id={listId} className="font-heading text-headline-story">Story circles</h2>
    {circles.length ? <ol className="divide-y divide-border-dark border border-border-dark bg-paper">
      {circles.map((circle, index) => {
        const key = keys[index];
        const invalid = Object.keys(errors).some((path) => path.startsWith(`stories.${index}.`));
        return <CircleRow key={key} id={`${listId}-${key}`} circle={circle} index={index} length={circles.length} errors={errors}
          expanded={open === key || invalid} toggle={() => setOpen(open === key ? undefined : key)}
          change={(patch) => set(circles.map((row, i) => i === index ? { ...row, ...patch } : row))}
          onMove={(to) => {
            setKeys(move(keys, index, to));
            set(move(circles, index, to));
            focus(key);
          }} remove={() => {
            setKeys(keys.filter((_, i) => i !== index));
            set(circles.filter((_, i) => i !== index));
            if (open === key) setOpen(undefined);
            focus(keys[index + 1] ?? keys[index - 1]);
          }} />;
      })}
    </ol> : <p className="text-muted">अभी कोई Story circle नहीं है।</p>}
    {errors.stories && <p id={`${listId}-error`} role="alert" className="text-newspaper-red">{errors.stories}</p>}
    <Button id={`${listId}-add`} variant="secondary" disabled={circles.length >= 20}
      aria-describedby={errors.stories ? `${listId}-error` : undefined} onClick={() => {
        const key = nextKey.current++;
        setKeys([...keys, key]);
        set([...circles, { label: "", hidden: false, storyIds: [], cover: null }]);
        setOpen(key);
        focus(key, true);
      }}>Add circle</Button>
    {circles.length >= 20 && <p className="text-meta text-muted">ज़्यादा से ज़्यादा 20 Story circles रख सकते हैं।</p>}
  </section>;
}
