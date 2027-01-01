"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { Move, SearchBox, move, useDesk } from "./site-fields";

export type StoryOption = { id: number; title: string; isPublished: boolean; featuredImage: string | null; publication?: string };
type Hit = { title: string; url: string; date: string };

function Results({ chosen, onPick, circle }: { chosen: number[]; onPick: (story: StoryOption) => void; circle: boolean }) {
  const [q, setQ] = useState("");
  const [warning, setWarning] = useState("");
  const [picking, setPicking] = useState<string>();
  const pending = useRef<AbortController>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const { data, error, reload } = useDesk<Hit[]>(`/api/search?${new URLSearchParams({ q, type: "story", sort: "latest" })}`);
  // Search answers with the public address only; the story itself carries the number we keep.
  function pick(hit: Hit) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setPicking(hit.url);
    setWarning("");
    api.get<{ data: StoryOption }>(`/api/articles/${encodeURIComponent(decodeURIComponent(hit.url.split("/").pop()!))}`, { stay: true, anonymous: true, signal: request.signal }).then(({ data: story }) => {
      if (request.signal.aborted) return;
      if (chosen.includes(story.id)) setWarning("यह खबर पहले से चुनी हुई है।");
      else if (story.isPublished) onPick(story);
      else setWarning("यह खबर अब वेबसाइट पर नहीं है।");
    }, () => {
      if (!request.signal.aborted) setWarning("यह खबर नहीं जुड़ सकी।");
    }).finally(() => {
      pending.current = null;
      if (!request.signal.aborted) setPicking(undefined);
    });
  }
  return <div className="space-y-4">
    <SearchBox label={circle ? "Search by headline or keyword" : "हेडलाइन या शब्द से खोजें"} onSearch={setQ} english={circle} />
    {warning && <p role="alert" className="text-newspaper-red">{warning}</p>}
    {error ? <ErrorState message={circle ? "खबरें नहीं खुलीं।" : errorMessage(error, "खबरें नहीं खुलीं।")} onRetry={reload} /> : !data ? <LoadingState />
      : data.length ? <ul className="divide-y divide-border border-y border-border">{data.map((hit) => <li key={hit.url}>
        <button type="button" onClick={() => pick(hit)} aria-busy={picking === hit.url} disabled={picking !== undefined} className="block min-h-12 w-full px-2 py-2 text-left hover:bg-cream-dark">
          <span className="block font-semibold">{hit.title}</span>
          <span className="text-meta text-muted">{formatDate(hit.date)}</span>
        </button>
      </li>)}</ul> : <EmptyState title={circle ? "No stories found" : "कोई खबर नहीं मिली"} text="दूसरे शब्द से खोजें। यहाँ सिर्फ़ प्रकाशित खबरें मिलती हैं।" />}
  </div>;
}

export function StoryPicker({ ids, onChange, error, circle }: {
  ids: number[]; onChange: (ids: number[]) => void; error?: string;
  circle?: { stories?: StoryOption[]; failed: boolean };
}) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<StoryOption[]>([]);
  const errorId = useId();
  const [saved] = useState(ids);
  const { data } = useDesk<StoryOption[]>(!circle && saved.length ? `/api/articles?limit=100&ids=${saved.join(",")}` : "");
  const loaded = circle ? circle.stories : data;
  const titles = new Map((circle ? loaded ?? added : [...(loaded ?? []), ...added]).map((row) => [row.id, row.title]));
  const atLimit = !!circle && ids.length >= 15;
  const choose = circle ? "Add story" : "खबर चुनें";
  return <div className="space-y-2">
    <p className="text-ui font-bold">{circle ? "Stories" : "सबसे ऊपर दिखने वाली खबरें"}</p>
    {!circle && <p className="text-meta text-muted">{ids.length ? "ये खबरें इसी क्रम में पहले दिखेंगी, बाकी जगह अपने आप भरेगी।" : "अभी खबरें अपने आप आ रही हैं। चाहें तो खुद चुनें।"}</p>}
    {!!ids.length && <ol className="divide-y divide-border border-y border-border">{ids.map((id, i) => {
      const title = titles.get(id) ?? (circle?.failed ? "खबर नहीं खुली" : loaded || (!circle && !saved.includes(id)) ? "यह खबर अब वेबसाइट पर नहीं है" : "खुल रही है…");
      return <li key={id} className="flex flex-wrap items-center gap-2 py-2">
        <span className="min-w-40 flex-1">{title}</span>
        <Move label={title} index={i} length={ids.length} onMove={(to) => onChange(move(ids, i, to))} english={!!circle} />
        <Button type="button" variant="text" onClick={() => onChange(ids.filter((row) => row !== id))}>{circle ? "Remove" : "हटाएँ"}<span className="sr-only">, {title}</span></Button>
      </li>;
    })}</ol>}
    {error && <p id={errorId} role="alert" className="text-newspaper-red">{error}</p>}
    {atLimit && <p className="text-meta text-muted">एक Circle में ज़्यादा से ज़्यादा 15 खबरें रख सकते हैं।</p>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" disabled={atLimit} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}>{choose}</Button>
      </DialogTrigger>
      <DialogContent title={choose}><Results chosen={ids} circle={!!circle} onPick={(story) => {
        setAdded([...added, story]);
        onChange([...ids, story.id]);
        setOpen(false);
      }} /></DialogContent>
    </Dialog>
  </div>;
}
