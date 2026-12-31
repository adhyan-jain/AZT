"use client";

import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { Move, SearchBox, move, useDesk } from "./site-fields";

type Story = { id: number; title: string };
type Hit = { title: string; url: string; date: string };

function Results({ chosen, onPick }: { chosen: number[]; onPick: (story: Story) => void }) {
  const [q, setQ] = useState("");
  const [warning, setWarning] = useState("");
  const { data, error, reload } = useDesk<Hit[]>(`/api/search?${new URLSearchParams({ q, type: "story", sort: "latest" })}`);
  // Search answers with the public address only; the story itself carries the number we keep.
  function pick(hit: Hit) {
    setWarning("");
    api.get<{ data: Story }>(`/api/articles/${encodeURIComponent(decodeURIComponent(hit.url.split("/").pop()!))}`, { stay: true }).then(({ data: story }) => {
      if (chosen.includes(story.id)) setWarning("यह खबर पहले से चुनी हुई है।");
      else onPick({ id: story.id, title: story.title });
    }, (err) => setWarning(errorMessage(err, "यह खबर नहीं जुड़ सकी।")));
  }
  return <div className="space-y-4">
    <SearchBox label="हेडलाइन या शब्द से खोजें" onSearch={setQ} />
    {warning && <p role="alert" className="text-newspaper-red">{warning}</p>}
    {error ? <ErrorState message={errorMessage(error, "खबरें नहीं खुलीं।")} onRetry={reload} /> : !data ? <LoadingState />
      : data.length ? <ul className="divide-y divide-border border-y border-border">{data.map((hit) => <li key={hit.url}>
        <button type="button" onClick={() => pick(hit)} className="block min-h-12 w-full px-2 py-2 text-left hover:bg-cream-dark">
          <span className="block font-semibold">{hit.title}</span>
          <span className="text-meta text-muted">{formatDate(hit.date)}</span>
        </button>
      </li>)}</ul> : <EmptyState title="कोई खबर नहीं मिली" text="दूसरे शब्द से खोजें। यहाँ सिर्फ़ प्रकाशित खबरें मिलती हैं।" />}
  </div>;
}

export function StoryPicker({ ids, onChange, error }: { ids: number[]; onChange: (ids: number[]) => void; error?: string }) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<Story[]>([]);
  const [saved] = useState(ids);
  const { data } = useDesk<Story[]>(saved.length ? `/api/articles?limit=100&ids=${saved.join(",")}` : "");
  const titles = new Map([...(data ?? []), ...added].map((row) => [row.id, row.title]));
  return <div className="space-y-2">
    <p className="text-ui font-bold">सबसे ऊपर दिखने वाली खबरें</p>
    <p className="text-meta text-muted">{ids.length ? "ये खबरें इसी क्रम में पहले दिखेंगी, बाकी जगह अपने आप भरेगी।" : "अभी खबरें अपने आप आ रही हैं। चाहें तो खुद चुनें।"}</p>
    {!!ids.length && <ol className="divide-y divide-border border-y border-border">{ids.map((id, i) => {
      const title = titles.get(id) ?? (data || !saved.includes(id) ? "यह खबर अब वेबसाइट पर नहीं है" : "खुल रही है…");
      return <li key={id} className="flex flex-wrap items-center gap-2 py-2">
        <span className="min-w-40 flex-1">{title}</span>
        <Move label={title} index={i} length={ids.length} onMove={(to) => onChange(move(ids, i, to))} />
        <Button type="button" variant="text" onClick={() => onChange(ids.filter((row) => row !== id))}>हटाएँ<span className="sr-only">, {title}</span></Button>
      </li>;
    })}</ol>}
    {error && <p role="alert" className="text-newspaper-red">{error}</p>}
    <Button type="button" variant="secondary" aria-invalid={error ? true : undefined} onClick={() => setOpen(true)}>खबर चुनें</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="खबर चुनें"><Results chosen={ids} onPick={(story) => { setAdded([...added, story]); onChange([...ids, story.id]); setOpen(false); }} /></DialogContent>
    </Dialog>
  </div>;
}
