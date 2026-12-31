"use client";

import { useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Choice, Line, Paragraph, fieldErrors, ist, localInput, mediaDesk, mediaKinds, siteDesk, useDesk, type MediaKind } from "@/components/admin/site-fields";
import { Picture } from "@/components/azt/site-content";
import { Button } from "@/components/ui/button";
import { Field, Input, controlClass } from "@/components/ui/fields";
import { api, errorMessage, errorStatus, sendUpload } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import type { MediaPicture } from "@/lib/site-content";

type Tag = { id: number; name: string };
type Asset = MediaPicture & {
  name: string; kind: MediaKind; version: number; rights: string; rightsExpiresAt: string | null;
  tags?: Tag[]; revokedAt: string | null; archivedAt: string | null;
};
type Usage = {
  revisions: { pageSlug: string | null; documentKey: string | null; version: number }[];
  galleries: { slug: string; title: string }[];
  videos: { slug: string; title: string }[];
  stories: { id: number; title: string }[];
  hiddenStoryCount: number;
  timeline: { id: number; title: string }[];
  team: { id: number; name: string }[];
};
const formats: Record<MediaKind, { key: string; accept: string }> = {
  IMAGE: { key: "image", accept: ".jpg,.jpeg,.png,.webp" },
  VIDEO: { key: "video", accept: ".mp4" },
  SUBTITLE: { key: "subtitles", accept: ".vtt" },
  EVIDENCE: { key: "evidence", accept: ".pdf" },
};
const kindOptions = Object.entries(mediaKinds).map(([value, label]) => ({ value, label }));

function send(file: File, kind: MediaKind, progress: (percent: number) => void, replace?: Asset) {
  const form = new FormData();
  form.append("file", file);
  form.append("format", formats[kind].key);
  if (replace) form.append("expectedVersion", String(replace.version));
  return sendUpload<{ data: Asset }>(replace ? `${mediaDesk}/${replace.name}/replace` : mediaDesk, form, progress);
}

function UploadMany({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<MediaKind>("IMAGE");
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<string[]>([]);
  const [progress, setProgress] = useState<number>();
  const busy = progress !== undefined;
  async function upload() {
    setResults([]);
    setProgress(0);
    let uploaded = false;
    const failed: File[] = [];
    for (const file of files) {
      setProgress(0);
      try {
        await send(file, kind, setProgress);
        uploaded = true;
        setResults((previous) => [...previous, `${file.name} · अपलोड हुई`]);
      } catch (error) {
        failed.push(file);
        setResults((previous) => [...previous, `${file.name} · ${errorMessage(error, "अपलोड नहीं हुई।")}`]);
      }
    }
    setFiles(failed);
    setProgress(undefined);
    if (uploaded) onDone();
  }
  return <form className="space-y-3 border-b border-border pb-4" onSubmit={(e) => { e.preventDefault(); void upload(); }}>
    <div className="grid items-end gap-3 sm:grid-cols-2">
      <Choice label="फ़ाइल का प्रकार" value={kind} options={kindOptions} disabled={busy}
        onChange={(e) => { setKind(e.target.value as MediaKind); setFiles([]); }} />
      <Field label="फ़ाइलें चुनें">{(p) => <Input key={kind} {...p} type="file" multiple accept={formats[kind].accept}
        disabled={busy} onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />}</Field>
    </div>
    {!!files.length && !busy && <ul className="text-meta">{files.map((file, i) => <li key={i}>{file.name}</li>)}</ul>}
    <Button type="submit" disabled={!files.length || busy}>अपलोड करें</Button>
    {busy && <progress className="ml-3" aria-label="अपलोड की प्रगति" value={progress} max={100} />}
    <ul aria-live="polite" className="space-y-1">{results.map((result, i) => <li key={i}>{result}</li>)}</ul>
  </form>;
}

function UsageList({ asset }: { asset: Asset }) {
  const { data, error, reload } = useDesk<Usage>(`${mediaDesk}/${asset.name}/usage`);
  if (error) return <ErrorState message={errorMessage(error, "इस्तेमाल की सूची नहीं खुली।")} onRetry={reload} />;
  if (!data) return <LoadingState />;
  const rows = [
    ...data.stories.map((row) => `खबर · ${row.title}`),
    ...(data.hiddenStoryCount ? [`जिन खबरों को आप नहीं खोल सकते · ${data.hiddenStoryCount}`] : []),
    ...data.revisions.map((row) => `${row.pageSlug ? "पेज" : "वेबसाइट"} · ${row.pageSlug ?? row.documentKey} · प्रति ${row.version}`),
    ...data.galleries.map((row) => `गैलरी · ${row.title}`),
    ...data.videos.map((row) => `वीडियो · ${row.title}`),
    ...data.timeline.map((row) => `उपलब्धि · ${row.title}`),
    ...data.team.map((row) => `टीम · ${row.name}`),
  ];
  return rows.length ? <ul className="list-disc space-y-1 pl-5">{rows.map((row, i) => <li key={i}>{row}</li>)}</ul>
    : <EmptyState title="यह फ़ाइल कहीं इस्तेमाल नहीं हुई है" />;
}

function Editor({ initial, upload, onSaved }: { initial: Asset; upload: boolean; onSaved: () => void }) {
  const [asset, setAsset] = useState(initial);
  const [focalX, setX] = useState(initial.focalX);
  const [focalY, setY] = useState(initial.focalY);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [notice, setNotice] = useState("");
  const [warning, setWarning] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: options } = useDesk<{ tags: Tag[] }>(`${siteDesk}/options`);
  useUnsaved(dirty);

  async function run(action: "edit" | "archive" | "restore" | "revoke" | "replace", body?: Record<string, unknown>, file?: File) {
    const path = `${mediaDesk}/${asset.name}`;
    const versioned = { ...body, expectedVersion: asset.version };
    setBusy(true);
    setNotice("");
    setWarning("");
    setErrors({});
    try {
      const response = action === "replace" && file ? await send(file, asset.kind, setProgress, asset)
        : action === "edit" ? await api.patch<{ data: Asset }>(path, versioned)
          : await api.post<{ data: Asset }>(`${path}/${action}`, versioned);
      setAsset(response.data);
      if (action === "edit") setDirty(false);
      setNotice(action === "revoke" ? "फ़ाइल वापस ली गई।" : action === "archive" ? "फ़ाइल संग्रह में रखी गई।" : action === "restore" ? "फ़ाइल वापस आ गई।" : "बदलाव सहेजे गए।");
      onSaved();
    } catch (error) {
      setWarning(errorMessage(error, "बदलाव सहेजे नहीं गए।"));
      setErrors(fieldErrors(error));
      focusFirstInvalid();
    } finally {
      setProgress(undefined);
      setBusy(false);
    }
  }
  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (key: string) => String(values.get(key) ?? "");
    void run("edit", {
      alt: text("alt"), caption: text("caption"), credit: text("credit"), rights: text("rights"),
      rightsExpiresAt: ist(text("expiry")), focalX, focalY,
      tagIds: options ? values.getAll("tags").map(Number) : (initial.tags ?? []).map(({ id }) => id),
    });
  }
  return <section className="space-y-4 border-t border-border pt-4">
    <h2 className="break-all font-heading text-headline-story">{asset.caption || asset.alt || asset.name}</h2>
    {!asset.revokedAt ? <>
      {asset.kind === "IMAGE" ? <div className="max-w-md"><Picture picture={{ ...asset, url: `${asset.url}?v=${asset.version}`, focalX, focalY }} cover /></div>
        : <a href={asset.url} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer">फ़ाइल खोलें</a>}
      <form onSubmit={edit} onChange={() => setDirty(true)}>
        <fieldset disabled={busy} className="space-y-3">
          <Line label="तस्वीर का विवरण" name="alt" defaultValue={asset.alt} error={errors.alt} />
          <Line label="कैप्शन" name="caption" defaultValue={asset.caption} error={errors.caption} />
          <Line label="श्रेय" name="credit" defaultValue={asset.credit} error={errors.credit} />
          <Paragraph label="उपयोग के अधिकार" name="rights" defaultValue={asset.rights} error={errors.rights} />
          <Line label="अधिकार की अंतिम तारीख और समय (भारतीय समय)" type="datetime-local" name="expiry" defaultValue={localInput(asset.rightsExpiresAt)} error={errors.rightsExpiresAt} />
          {asset.kind === "IMAGE" && <div className="grid gap-3 sm:grid-cols-2">
            <Line label="तस्वीर का केंद्र, बाएँ से (%)" type="number" min={0} max={100} step="any" value={+(focalX * 100).toFixed(4)} required
              onChange={(e) => setX(+e.target.value / 100)} error={errors.focalX} />
            <Line label="तस्वीर का केंद्र, ऊपर से (%)" type="number" min={0} max={100} step="any" value={+(focalY * 100).toFixed(4)} required
              onChange={(e) => setY(+e.target.value / 100)} error={errors.focalY} />
          </div>}
          {options?.tags.length ? <Field label="टैग" error={errors.tagIds}>{(p) => <select {...p} multiple name="tags" size={Math.min(6, Math.max(2, options.tags.length))}
            className={controlClass} defaultValue={initial.tags?.map((tag) => String(tag.id))}>
            {options.tags.map((tag) => <option className="min-h-11 py-3" value={tag.id} key={tag.id}>{tag.name}</option>)}
          </select>}</Field> : null}
          <Button type="submit" disabled={!dirty || busy}>बदलाव सहेजें</Button>
        </fieldset>
      </form>
      {upload && <Field label="नई फ़ाइल से बदलें">{(p) => <Input {...p} type="file" accept={formats[asset.kind].accept} disabled={busy}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void run("replace", undefined, file); }} />}</Field>}
      {progress !== undefined && <progress aria-label="अपलोड की प्रगति" value={progress} max={100} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void run(asset.archivedAt ? "restore" : "archive")}>{asset.archivedAt ? "संग्रह से वापस लाएँ" : "संग्रह में रखें"}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => {
          if (window.confirm("फ़ाइल हर सार्वजनिक जगह से वापस लें?")) void run("revoke");
        }}>फ़ाइल वापस लें</Button>
      </div>
    </> : <Notice tone="info">फ़ाइल वापस ली जा चुकी है।</Notice>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    <details>
      <summary className="min-h-11 cursor-pointer py-2 font-bold">कहाँ इस्तेमाल हुई</summary>
      <UsageList asset={asset} />
    </details>
  </section>;
}

export default function MediaDeskPage() {
  const { user, access } = useAuth();
  const upload = user?.role === "ADMIN" || access.permissions.includes("media.upload");
  const [filters, setFilters] = useState({ q: "", state: "active", kind: "" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Asset>();
  const params = new URLSearchParams({ ...filters, page: String(page) });
  if (!filters.kind) params.delete("kind");
  const { data, error, reload } = useDesk<{ data: Asset[]; total: number }>(`${mediaDesk}?${params}`, true);
  return <>
    <PageHeader title="मीडिया" />
    <div className="space-y-4">
      {upload && <UploadMany onDone={reload} />}
      <form className="grid items-end gap-3 lg:grid-cols-4" onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        setFilters({ q: String(values.get("q")), state: String(values.get("state")), kind: String(values.get("kind")) });
        setPage(1);
      }}>
        <Line label="फ़ाइल खोजें" name="q" />
        <Choice label="स्थिति" name="state" defaultValue="active" options={[
          { value: "active", label: "उपलब्ध" }, { value: "archived", label: "संग्रह में" },
          { value: "expired", label: "अधिकार समाप्त" }, { value: "revoked", label: "वापस ली गई" }, { value: "all", label: "सभी" },
        ]} />
        <Choice label="प्रकार" name="kind" options={[{ value: "", label: "सभी" }, ...kindOptions]} />
        <Button variant="secondary" type="submit">खोजें</Button>
      </form>
      {errorStatus(error) === 403 ? <NoAccess /> : error ? <ErrorState message={errorMessage(error, "फ़ाइलें नहीं खुलीं।")} onRetry={reload} />
        : !data ? <LoadingState /> : data.data.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.data.map((asset) => <li key={asset.name}>
            <Button variant="secondary" className="h-auto max-w-full wrap-anywhere" aria-pressed={asset.name === selected?.name} onClick={() => setSelected(asset)}>
              {asset.caption || asset.alt || asset.name}
            </Button>
          </li>)}
        </ul> : <EmptyState title="कोई फ़ाइल नहीं मिली" />}
      {(page > 1 || (data && page * 30 < data.total)) && <div className="flex gap-2">
        <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>पिछला पेज</Button>
        <Button variant="secondary" disabled={!data || page * 30 >= data.total} onClick={() => setPage(page + 1)}>अगला पेज</Button>
      </div>}
      {selected && <Editor key={selected.name} initial={selected} upload={upload} onSaved={reload} />}
    </div>
  </>;
}
