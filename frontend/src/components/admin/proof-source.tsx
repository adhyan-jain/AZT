"use client";

import { useRef, useState, type PointerEvent } from "react";
import { EmptyState, Notice } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { getImageUrl } from "@/lib/api";
import { adjustBox, enclosingBox, itemName, kinds, overlayOrder, roles, validBox } from "@/lib/desk";
import type { Box, Candidate, CandidateSummary, RunPage } from "@/types/api";

const borders = {
  STORY: "border-solid border-charcoal", AD: "border-dashed border-muted",
  NOTICE: "border-double border-charcoal", UNCERTAIN: "border-dotted border-gold-ink",
};
const positions = ([x0, y0, x1, y1]: Box) => ({
  left: (100 * x0) + "%", top: (100 * y0) + "%",
  width: (100 * (x1 - x0)) + "%", height: (100 * (y1 - y0)) + "%",
});
type Mode = "draw" | "box" | "crop";
export type BoxEdit = { mode: Mode; bbox: Box; original?: Box; blockId?: number };

export function PrintCrop({ item, fileId, large = false }: { item: CandidateSummary; fileId: number; large?: boolean }) {
  const crop = item.crop;
  if (!crop || !validBox(crop.bbox, 0)) return null;
  const [x0, y0, x1, y1] = crop.bbox;
  const w = x1 - x0;
  const h = y1 - y0;
  const image = getImageUrl("/edition-files/" + fileId + "/pages/" + crop.pageNumber + (large ? "/preview" : "/thumb"));
  return <span aria-hidden className={"relative block overflow-hidden border border-border-dark " + (large ? "max-w-80" : "w-24 shrink-0")}
    style={{ aspectRatio: Math.max(1, Math.min(5, w / h * 0.75)) }}>
    {/* eslint-disable-next-line @next/next/no-img-element -- authenticated page stream */}
    <img src={image} alt="" loading="lazy" className="absolute max-w-none" style={{
      left: (-100 * x0 / w) + "%", top: (-100 * y0 / h) + "%", width: (100 / w) + "%", height: (100 / h) + "%",
    }} />
  </span>;
}

export default function ProofSource({ page, selected, blockId, onSelect, edit, onBox, onSave, onCancel, busy }: {
  page: RunPage; selected?: number; blockId?: number;
  onSelect: (item: Candidate, blockId: number) => void;
  edit: BoxEdit | null; onBox: (bbox: Box) => void; onSave: () => void; onCancel: () => void; busy: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number[]; bbox: Box; resize: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const parts = page.candidates.flatMap((item, i) => item.blocks.flatMap((block, j) =>
    block.pageNumber === page.pageNumber ? [{ item, block, id: block.id, label: (i + 1) + "." + (j + 1) }] : [],
  ));
  const ordered = overlayOrder(parts.flatMap((part) => validBox(part.block.bbox, 0) ? [{ ...part, bbox: part.block.bbox }] : []));
  const boxError = edit && (!validBox(edit.bbox)
    ? "सही चौड़ाई और ऊँचाई रखें।"
    : edit.mode === "crop" && edit.original && edit.bbox.some((n, i) => i < 2 ? n < edit.original![i] : n > edit.original![i])
      ? "कटाई पुराने बॉक्स के अंदर रखें।" : undefined);
  const point = (e: PointerEvent) => {
    const rect = frame.current!.getBoundingClientRect();
    return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (!edit || busy || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: point(e), bbox: edit.bbox, resize: (e.target as HTMLElement).dataset.resize === "true" };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!edit || !drag.current) return;
    const next = point(e);
    const { start, bbox, resize } = drag.current;
    onBox(edit.mode === "draw" ? enclosingBox(start, next) : adjustBox(bbox, next[0] - start[0], next[1] - start[1], resize));
  };
  const select = (item: Candidate, id: number) => onSelect(item, id);
  const label = (part: (typeof parts)[number]) => part.label + " " + kinds[part.item.kind] + " · " + roles[part.block.role] + " · " + itemName(part.item);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {failed && <Notice tone="error">इस पेज की तस्वीर नहीं खुली।</Notice>}
      <div ref={frame} className="relative isolate border border-border-dark bg-cream-dark" hidden={failed}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated page stream */}
        <img src={getImageUrl(page.image.preview)} alt={"छपा पेज " + page.pageNumber} width={page.widthPt ?? undefined}
          height={page.heightPt ?? undefined} className="block h-auto w-full" onError={() => setFailed(true)} />
        {ordered.map((part, i) => {
          const on = part.item.id === selected && part.id === blockId;
          return <button key={part.id} type="button" aria-pressed={on} aria-label={label(part)} disabled={!!edit} onClick={() => select(part.item, part.id)}
            data-region={part.id} style={{ ...positions(part.bbox), zIndex: i + 1 }}
            className={"absolute border-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 " + borders[part.item.kind] +
              (on ? " bg-newspaper-red/15 outline-2 outline-newspaper-red" : "")}>
            <span aria-hidden className={"pointer-events-none absolute top-0 left-0 max-w-full truncate px-1 text-xs text-white " + (on ? "bg-newspaper-red" : "bg-charcoal")}>
              {part.label} {kinds[part.item.kind]}
            </span>
          </button>;
        })}
        {edit && <div className="absolute inset-0 touch-none" style={{ zIndex: ordered.length + 1 }} onPointerDown={start}
          onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          {validBox(edit.bbox) && <div className="absolute border-2 border-newspaper-red bg-newspaper-red/15"
            style={positions(edit.bbox)}>
            {edit.mode !== "draw" && <span data-resize="true" className="absolute top-full left-full size-11 cursor-nwse-resize border-t-4 border-l-4 border-newspaper-red" />}
          </div>}
        </div>}
      </div>
      {edit ? (
        <form className="flex flex-col gap-2" noValidate onSubmit={(e) => { e.preventDefault(); if (!boxError) onSave(); }}>
          <p className="text-meta">पेज पर खींचें या नीचे प्रतिशत भरें। तीर से बॉक्स सरकेगा। Shift और तीर से आकार बदलेगा।</p>
          <Button variant="secondary" type="button" onKeyDown={(e) => {
            const offsets: Record<string, number[]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            const delta = offsets[e.key];
            if (!delta || !validBox(edit.bbox)) return;
            e.preventDefault();
            onBox(adjustBox(edit.bbox, delta[0] / 100, delta[1] / 100, e.shiftKey));
          }}>तीर से बॉक्स बदलें</Button>
          <div className="grid grid-cols-2 gap-2">
            {["बाएँ (%)", "ऊपर (%)", "दाएँ (%)", "नीचे (%)"].map((name, i) => (
              <Field key={name} label={name} error={i === 3 ? boxError || undefined : undefined}>{(props) =>
                <Input {...props} type="number" min="0" max="100" step="0.01"
                  value={Number.isFinite(edit.bbox[i]) ? Math.round(edit.bbox[i] * 10000) / 100 : ""}
                  onChange={(e) => {
                    const next = [...edit.bbox] as Box;
                    next[i] = Number.isNaN(e.target.valueAsNumber) ? NaN : Math.round(e.target.valueAsNumber * 100) / 10000;
                    onBox(next);
                  }} />
              }</Field>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={busy} disabled={!!boxError}>बॉक्स सहेजें</Button>
            <Button variant="secondary" onClick={onCancel}>रहने दें</Button>
          </div>
        </form>
      ) : (
        <>
          {!failed && <a href={getImageUrl(page.image.preview)} target="_blank" rel="noreferrer" className={buttonClass("link")}>तस्वीर बड़ी खोलें</a>}
          <details>
            <summary className="min-h-11 cursor-pointer focus-visible:outline">पेज के हिस्से</summary>
            {!parts.length && <EmptyState title="इस पेज पर कोई हिस्सा नहीं है।" />}
            <ul>{parts.map((part) => <li key={part.id}>
              <Button variant="text" className="h-auto whitespace-normal text-left" aria-pressed={part.item.id === selected && part.id === blockId}
                onClick={() => select(part.item, part.id)}>{label(part)}</Button>
            </li>)}</ul>
          </details>
        </>
      )}
    </div>
  );
}
