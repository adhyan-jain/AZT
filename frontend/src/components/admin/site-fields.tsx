"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, controlClass } from "@/components/ui/fields";
import { ApiError, api, errorMessage } from "@/lib/api";

export const siteDesk = "/api/admin/site";
export const mediaDesk = "/api/admin/media";
export const readDesk = async <T,>(path: string, signal?: AbortSignal) => (await api.get<{ data: T }>(path, { signal, stay: true })).data;
export const ist = (value: string) => value ? `${value}:00+05:30` : null;
const localTime = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
export const localInput = (value: string | null) => value ? localTime.format(new Date(value)).replace(" ", "T") : "";
export const splitIds = (value: string) => value.trim() ? value.trim().split(/[\s,]+/).map(Number) : [];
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

export function Move({ index, length, onMove, label }: { index: number; length: number; onMove: (to: number) => void; label: string }) {
  return <>
    <Button type="button" variant="secondary" aria-label={`${label} ऊपर करें`} disabled={!index} onClick={() => onMove(index - 1)}>ऊपर</Button>
    <Button type="button" variant="secondary" aria-label={`${label} नीचे करें`} disabled={index + 1 === length} onClick={() => onMove(index + 1)}>नीचे</Button>
  </>;
}

export function move<T>(rows: T[], from: number, to: number) {
  const next = [...rows];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export type MediaKind = "IMAGE" | "VIDEO" | "SUBTITLE" | "EVIDENCE";
export const mediaKinds = { IMAGE: "तस्वीर", VIDEO: "वीडियो", SUBTITLE: "उपशीर्षक", EVIDENCE: "प्रमाण PDF" };
type AssetOption = { name: string; caption: string; alt: string };

export function AssetPicker({ label, kind = "IMAGE", value, onChange, error }: {
  label: string; kind?: MediaKind; value: string | null; onChange: (value: string | null) => void; error?: string;
}) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState<string>();
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [status, setStatus] = useState("");
  function lookup() {
    setStatus("फ़ाइलें खोज रहे हैं…");
    const params = new URLSearchParams({ q, kind });
    void readDesk<AssetOption[]>(`${mediaDesk}?${params}`).then((result) => {
      setAssets(result);
      setSearch(q);
      setStatus(result.length ? "" : "कोई फ़ाइल नहीं मिली।");
    }, (err) => setStatus(errorMessage(err, "फ़ाइलें नहीं मिलीं।")));
  }
  return <fieldset className="space-y-2">
    <legend className="text-ui font-bold">{label}</legend>
    <div className="flex flex-wrap items-end gap-2">
      <Line label="फ़ाइल खोजें" value={q} onChange={(event) => setQ(event.target.value)} />
      <Button type="button" variant="secondary" onClick={lookup}>खोजें</Button>
    </div>
    <Choice label={label} error={error} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)} options={[
      { value: "", label: "कोई फ़ाइल नहीं" },
      ...(value && !assets.some((row) => row.name === value) ? [{ value, label: value }] : []),
      ...assets.map((row) => ({ value: row.name, label: row.caption || row.alt || row.name })),
    ]} />
    <p role="status" className="text-meta">{status || (search !== undefined && assets.length === 30 ? "और फ़ाइलों के लिए खोज बदलें।" : "")}</p>
  </fieldset>;
}

export function useDesk<T>(path: string, envelope = false) {
  const [state, setState] = useState<{ path: string; data?: T; error?: unknown }>({ path: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    const query = envelope ? api.get<T>(path, { signal: request.signal, stay: true }) : readDesk<T>(path, request.signal);
    void query.then((data) => {
      if (!request.signal.aborted) setState({ path, data });
    }, (error) => {
      if (!request.signal.aborted) setState({ path, error });
    });
    return () => request.abort();
  }, [path, retry, envelope]);
  return { ...(state.path === path ? state : {}), reload: () => setRetry((n) => n + 1) };
}
