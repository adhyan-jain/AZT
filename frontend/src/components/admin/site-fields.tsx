"use client";

import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { ArrowDown, ArrowUp, Captions, FileText, Film, Image as ImageIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Textarea, controlClass } from "@/components/ui/fields";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";
import { mediaUrl } from "@/lib/site-content";

export const siteDesk = "/api/admin/site";
export const mediaDesk = "/api/admin/media";
export const readDesk = async <T,>(path: string, signal?: AbortSignal) => (await api.get<{ data: T }>(path, { signal, stay: true })).data;
export const ist = (value: string) => value ? `${value}:00+05:30` : null;
const localTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
export const localInput = (value: string | null) => value ? localTime.format(new Date(value)).replace(" ", "T") : "";
export const fieldErrors = (error: unknown): Record<string, string> =>
  error instanceof ApiError && Array.isArray(error.details)
    ? Object.fromEntries(error.details.filter((row) => typeof row?.path === "string").map((row) => [row.path, "इस फ़ील्ड की जानकारी जाँचें।"]))
    : {};

export function Line({ label, error, ...props }: ComponentProps<typeof Input> & { label: string; error?: string }) {
  return <Field label={label} error={error}>{(field) => <Input {...field} {...props} />}</Field>;
}

export function Paragraph({ label, error, ...props }: ComponentProps<typeof Textarea> & { label: string; error?: string }) {
  return <Field label={label} error={error}>{(field) => <Textarea {...field} {...props} />}</Field>;
}

export function Choice({ label, error, options, ...props }: ComponentProps<"select"> & {
  label: string; error?: string; options: readonly { value: string; label: string }[];
}) {
  return <Field label={label} error={error}>{(field) =>
    <select {...field} {...props} className={controlClass}>
      {options.map((row) => <option key={row.value} value={row.value}>{row.label}</option>)}
    </select>
  }</Field>;
}

const iconButton = "px-0 w-12";

export function Move({ index, length, onMove, label, english = false }: { index: number; length: number; onMove: (to: number) => void; label: string; english?: boolean }) {
  return <>
    <Button type="button" variant="secondary" className={iconButton} aria-label={english ? `Move ${label} up` : `${label} ऊपर करें`} disabled={!index} onClick={() => onMove(index - 1)}><ArrowUp aria-hidden className="size-5" /></Button>
    <Button type="button" variant="secondary" className={iconButton} aria-label={english ? `Move ${label} down` : `${label} नीचे करें`} disabled={index + 1 === length} onClick={() => onMove(index + 1)}><ArrowDown aria-hidden className="size-5" /></Button>
  </>;
}

/** Links, so unsaved work is asked about before the list changes and the address can be shared. */
export function ListTabs({ label, param, current, options }: { label: string; param: string; current: string; options: readonly { value: string; label: string }[] }) {
  return <nav aria-label={label} className="mb-4 flex flex-wrap gap-x-1 border-b border-border-dark">
    {options.map((row) => <Link key={row.value} href={`?${param}=${row.value}`} scroll={false} aria-current={row.value === current ? "page" : undefined}
      className="inline-flex min-h-11 shrink-0 items-center border-b-3 border-transparent px-3 text-ui font-semibold text-charcoal-light hover:text-charcoal aria-[current=page]:border-newspaper-red aria-[current=page]:text-charcoal">
      {row.label}
    </Link>)}
  </nav>;
}

/** A search box that can sit inside another form. */
export function SearchBox({ label, initial = "", onSearch, english = false }: { label: string; initial?: string; onSearch: (q: string) => void; english?: boolean }) {
  const [q, setQ] = useState(initial);
  return <div className="flex items-end gap-2" onChange={(e) => e.stopPropagation()}>
    <div className="min-w-0 flex-1"><Line label={label} type="search" value={q} onChange={(e) => setQ(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSearch(q.trim()); } }} /></div>
    <Button type="button" variant="secondary" onClick={() => onSearch(q.trim())}>{english ? "Search" : "खोजें"}</Button>
  </div>;
}

export function move<T>(rows: T[], from: number, to: number) {
  const next = [...rows];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export type MediaKind = "IMAGE" | "VIDEO" | "SUBTITLE" | "EVIDENCE";
export const mediaKinds = { IMAGE: "तस्वीर", VIDEO: "वीडियो", SUBTITLE: "वीडियो के सबटाइटल", EVIDENCE: "सबूत का PDF" };
const kindIcons = { IMAGE: ImageIcon, VIDEO: Film, SUBTITLE: Captions, EVIDENCE: FileText };
type AssetOption = { name: string; caption: string; alt: string; kind: MediaKind; version: number; createdAt: string; focalX: number; focalY: number };

/** Uploads have no title of their own until staff write one, so the date stands in for it. */
export const assetTitle = (asset: Pick<AssetOption, "caption" | "alt" | "kind" | "createdAt">) =>
  asset.caption || asset.alt || `${mediaKinds[asset.kind]}, ${formatDateTime(asset.createdAt)}`;

export function AssetThumb({ asset }: { asset: Pick<AssetOption, "name" | "kind"> & Partial<AssetOption> }) {
  const Icon = kindIcons[asset.kind];
  return asset.kind === "IMAGE"
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={`${mediaUrl(asset.name)}${asset.version ? `?v=${asset.version}` : ""}`} alt="" loading="lazy" className="aspect-[4/3] w-full bg-cream-dark object-cover"
      style={{ objectPosition: `${(asset.focalX ?? 0.5) * 100}% ${(asset.focalY ?? 0.5) * 100}%` }} />
    : <span className="flex aspect-[4/3] w-full items-center justify-center bg-cream-dark"><Icon aria-hidden className="size-8 text-muted" /></span>;
}

export function AssetGrid<T extends AssetOption>({ assets, onPick }: { assets: T[]; onPick: (asset: T) => void }) {
  return <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
    {assets.map((asset) => <li key={asset.name}>
      <button type="button" onClick={() => onPick(asset)} className="block h-full w-full overflow-hidden rounded-control border border-border-dark bg-paper text-left hover:border-charcoal">
        <AssetThumb asset={asset} />
        <span className="line-clamp-2 p-2 text-meta">{assetTitle(asset)}</span>
      </button>
    </li>)}
  </ul>;
}

function AssetChoices({ kind, onPick, english }: { kind: MediaKind; onPick: (name: string) => void; english: boolean }) {
  const [q, setQ] = useState("");
  const { data, error, reload } = useDesk<AssetOption[]>(`${mediaDesk}?${new URLSearchParams({ q, kind })}`);
  return <div className="space-y-4">
    <SearchBox label={english ? "Search by name or caption" : "नाम या कैप्शन से खोजें"} onSearch={setQ} english={english} />
    {error ? <ErrorState message={english ? "फ़ाइलें नहीं खुलीं।" : errorMessage(error, "फ़ाइलें नहीं खुलीं।")} onRetry={reload} /> : !data ? <LoadingState />
      : data.length ? <AssetGrid assets={data} onPick={(asset) => onPick(asset.name)} />
        : <EmptyState title={english ? "No images found" : "यहाँ कोई फ़ाइल नहीं है"} text="पहले फोटो और फ़ाइलें वाले पेज पर फ़ाइल अपलोड करें।" />}
    {data?.length === 30 && <p className="text-meta text-muted">सबसे नई 30 फ़ाइलें दिख रही हैं। पुरानी फ़ाइल के लिए खोजें।</p>}
  </div>;
}

export function AssetPicker({ label, kind = "IMAGE", value, onChange, error, english = false }: {
  label: string; kind?: MediaKind; value: string | null; onChange: (value: string | null) => void; error?: string; english?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <Field label={label} error={error}>{(field) => <div className="flex flex-wrap items-center gap-3">
    {value && <div className="w-28 overflow-hidden rounded-control"><AssetThumb asset={{ name: value, kind }} /></div>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button {...field} type="button" variant="secondary">{english ? value ? "Change image" : "Choose image" : value ? "बदलें" : "चुनें"}<span className="sr-only">, {label}</span></Button>
      </DialogTrigger>
      <DialogContent title={label}><AssetChoices kind={kind} english={english} onPick={(name) => { onChange(name); setOpen(false); }} /></DialogContent>
    </Dialog>
    {value && <Button type="button" variant="text" onClick={() => onChange(null)}>{english ? "Clear image" : "हटाएँ"}<span className="sr-only">, {label}</span></Button>}
  </div>}</Field>;
}

export function useDesk<T>(path: string, envelope = false) {
  const [state, setState] = useState<{ path: string; data?: T; error?: unknown }>({ path: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    const query = envelope ? api.get<T>(path, { signal: request.signal, stay: true }) : readDesk<T>(path, request.signal);
    void query.then((data) => {
      if (!request.signal.aborted) setState({ path, data });
    }, (error) => {
      if (!request.signal.aborted) setState({ path, error });
    });
    return () => request.abort();
  }, [path, retry, envelope]);
  const reload = useCallback(() => setRetry((n) => n + 1), []);
  return { ...(state.path === path ? state : {}), reload };
}
