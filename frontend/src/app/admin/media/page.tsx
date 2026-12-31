"use client";

import { Upload } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { AssetGrid, Choice, Line, Paragraph, SearchBox, fieldErrors, ist, localInput, mediaDesk, mediaKinds, siteDesk, useDesk, type MediaKind } from "@/components/admin/site-fields";
import { documents } from "@/components/admin/site-document-fields";
import { Picture } from "@/components/azt/site-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus, sendUpload } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import type { MediaPicture } from "@/lib/site-content";

type Tag = { id: number; name: string };
type Asset = MediaPicture & {
  name: string; kind: MediaKind; version: number; rights: string; rightsExpiresAt: string | null;
  tags?: Tag[]; createdAt: string; revokedAt: string | null; archivedAt: string | null;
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
const kindOf = (file: File) => (Object.keys(formats) as MediaKind[]).find((kind) =>
  formats[kind].accept.split(",").some((end) => file.name.toLowerCase().endsWith(end)));

function send(file: File, kind: MediaKind, progress: (percent: number) => void, replace?: Asset) {
  const form = new FormData();
  form.append("file", file);
  form.append("format", formats[kind].key);
  if (replace) form.append("expectedVersion", String(replace.version));
  return sendUpload<{ data: Asset }>(replace ? `${mediaDesk}/${replace.name}/replace` : mediaDesk, form, progress);
}

function UploadMany({ onDone }: { onDone: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<{ text: string; failed: boolean }[]>([]);
  const [current, setCurrent] = useState<{ name: string; percent: number }>();
  async function upload(files: File[]) {
    setResults([]);
    for (const file of files) {
      setCurrent({ name: file.name, percent: 0 });
      const kind = kindOf(file);
      let text = "अपलोड हो गई।";
      let failed = !kind;
      if (!kind) text = "यह फ़ाइल नहीं चलेगी। फोटो (JPG, PNG, WebP), MP4 वीडियो, VTT सबटाइटल या PDF चुनें।";
      else {
        try {
          await send(file, kind, (percent) => setCurrent({ name: file.name, percent }));
        } catch (error) {
          failed = true;
          text = errorMessage(error, "अपलोड नहीं हुई। दोबारा चुनें।");
        }
      }
      setResults((previous) => [...previous, { text: `${file.name}: ${text}`, failed }]);
    }
    setCurrent(undefined);
    onDone();
  }
  return <div className="space-y-2">
    <input ref={picker} type="file" multiple hidden accept={Object.values(formats).map((row) => row.accept).join(",")}
      onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) void upload(files); }} />
    <Button busy={!!current} onClick={() => picker.current?.click()}><Upload aria-hidden className="size-5" />फोटो या फ़ाइल अपलोड करें</Button>
    {current && <p className="flex flex-wrap items-center gap-3 break-all">{current.name}<progress aria-label="अपलोड की प्रगति" value={current.percent} max={100} /></p>}
    <ul aria-live="polite" className="space-y-1 break-all">{results.map((row, i) => <li key={i} className={row.failed ? "text-newspaper-red" : "text-success-ink"}>{row.text}</li>)}</ul>
  </div>;
}

function UsageList({ asset }: { asset: Asset }) {
  const { data, error, reload } = useDesk<Usage>(`${mediaDesk}/${asset.name}/usage`);
  if (error) return <ErrorState message={errorMessage(error, "इस्तेमाल की सूची नहीं खुली।")} onRetry={reload} />;
  if (!data) return <LoadingState />;
  const rows = [
    ...data.stories.map((row) => `खबर: ${row.title}`),
    ...(data.hiddenStoryCount ? [`ऐसी खबरें जो आप नहीं खोल सकते: ${data.hiddenStoryCount}`] : []),
    ...data.revisions.map((row) => `${row.pageSlug ? "पेज" : "वेबसाइट"}: ${row.pageSlug ?? documents[row.documentKey as keyof typeof documents] ?? row.documentKey}, बदलाव ${row.version}`),
    ...data.galleries.map((row) => `गैलरी: ${row.title}`),
    ...data.videos.map((row) => `वीडियो: ${row.title}`),
    ...data.timeline.map((row) => `उपलब्धि: ${row.title}`),
    ...data.team.map((row) => `टीम: ${row.name}`),
  ];
  return rows.length ? <ul className="list-disc space-y-1 pl-5">{rows.map((row, i) => <li key={i}>{row}</li>)}</ul>
    : <EmptyState title="यह अभी कहीं नहीं लगी है" />;
}

function Editor({ initial, upload, onSaved, dirty, setDirty }: { initial: Asset; upload: boolean; onSaved: () => void; dirty: boolean; setDirty: (dirty: boolean) => void }) {
  const [asset, setAsset] = useState(initial);
  const [focalX, setX] = useState(initial.focalX);
  const [focalY, setY] = useState(initial.focalY);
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
      setNotice(action === "revoke" ? "फ़ाइल हटा दी गई।" : action === "archive" ? "फ़ाइल छिपा दी गई।" : action === "restore" ? "फ़ाइल फिर से दिखने लगी।" : "बदलाव सहेजे गए।");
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
      alt: asset.kind === "IMAGE" ? text("alt") : asset.alt, caption: text("caption"), credit: text("credit"), rights: text("rights"),
      rightsExpiresAt: ist(text("expiry")), focalX, focalY,
      tagIds: options ? values.getAll("tags").map(Number) : (initial.tags ?? []).map(({ id }) => id),
    });
  }
  const problems = !!(errors.rights || errors.rightsExpiresAt || errors.tagIds);
  return <div className="space-y-4">
    {!asset.revokedAt ? <>
      {asset.kind === "IMAGE" ? <Picture picture={{ ...asset, url: `${asset.url}?v=${asset.version}`, focalX, focalY }} cover />
        : <a href={asset.url} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer">फ़ाइल खोलें</a>}
      <form onSubmit={edit} onChange={() => setDirty(true)}>
        <fieldset disabled={busy} className="space-y-3">
          <Line label="कैप्शन" name="caption" defaultValue={asset.caption} error={errors.caption} />
          {asset.kind === "IMAGE" && <Field label="फोटो में क्या दिख रहा है" help="जो लोग फोटो नहीं देख सकते, उन्हें यह पढ़कर सुनाया जाता है।" error={errors.alt}>
            {(p) => <Input {...p} name="alt" defaultValue={asset.alt} />}</Field>}
          <Line label="फोटो या वीडियो किसका है" name="credit" defaultValue={asset.credit} error={errors.credit} />
          <details open={problems || undefined}>
            <summary className="min-h-11 cursor-pointer py-2 font-bold">और विकल्प</summary>
            <div className="space-y-3">
              {asset.kind === "IMAGE" && <>
                <Focus label="फोटो कटे तो यह हिस्सा दिखे: बाएँ से दाएँ" value={focalX} onChange={setX} />
                <Focus label="ऊपर से नीचे" value={focalY} onChange={setY} />
              </>}
              <Paragraph label="इस्तेमाल की अनुमति (किससे, किस शर्त पर)" name="rights" defaultValue={asset.rights} error={errors.rights} />
              <Line label="अनुमति कब तक है (भारतीय समय)" type="datetime-local" name="expiry" defaultValue={localInput(asset.rightsExpiresAt)} error={errors.rightsExpiresAt} />
              {options?.tags.length ? <fieldset>
                <legend className="text-ui font-bold">टैग</legend>
                <div className="flex flex-wrap gap-x-5">{options.tags.map((tag) => <label key={tag.id} className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" name="tags" value={tag.id} defaultChecked={initial.tags?.some((row) => row.id === tag.id)} className="size-5 accent-newspaper-red" />{tag.name}</label>)}</div>
                {errors.tagIds && <p role="alert" className="text-newspaper-red">{errors.tagIds}</p>}
              </fieldset> : null}
            </div>
          </details>
          <Button type="submit" disabled={!dirty || busy}>सहेजें</Button>
        </fieldset>
      </form>
    </> : <Notice tone="info">यह फ़ाइल हटाई जा चुकी है।</Notice>}
    {progress !== undefined && <progress aria-label="अपलोड की प्रगति" value={progress} max={100} />}
    {warning && <Notice tone="error">{warning}</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    <details className="border-t border-border pt-2">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">यह कहाँ लगी है</summary>
      <UsageList asset={asset} />
    </details>
    {!asset.revokedAt && <details className="border-t border-border pt-2">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">बदलें, छिपाएँ या हटाएँ</summary>
      <div className="space-y-3">
        {upload && <Field label="इसकी जगह नई फ़ाइल लगाएँ" help="जहाँ-जहाँ यह लगी है, वहाँ नई फ़ाइल दिखेगी।">{(p) => <Input {...p} type="file" accept={formats[asset.kind].accept} disabled={busy}
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void run("replace", undefined, file); }} />}</Field>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => void run(asset.archivedAt ? "restore" : "archive")}>{asset.archivedAt ? "फिर से दिखाएँ" : "छिपाएँ"}</Button>
          <Button variant="danger" disabled={busy} onClick={() => {
            if (window.confirm("यह फ़ाइल वेबसाइट की हर जगह से हट जाएगी और वापस नहीं आएगी। हटाएँ?")) void run("revoke");
          }}>हमेशा के लिए हटाएँ</Button>
        </div>
      </div>
    </details>}
  </div>;
}

function Focus({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <Field label={label}>{(p) => <input {...p} type="range" min={0} max={100} value={Math.round(value * 100)} onChange={(e) => onChange(+e.target.value / 100)} className="min-h-11 w-full accent-newspaper-red" />}</Field>;
}

const states = [
  { value: "all", label: "सभी फ़ाइलें" },
  { value: "active", label: "सभी चालू फ़ाइलें" }, { value: "archived", label: "छिपाई हुई" },
  { value: "expired", label: "जिनकी अनुमति खत्म हुई" }, { value: "revoked", label: "हटाई हुई" },
];

export default function MediaDeskPage() {
  const name = useSearchParams().get("q") ?? "";
  return <MediaDesk key={name} name={name} />;
}

function MediaDesk({ name }: { name: string }) {
  const { user, access } = useAuth();
  const upload = user?.role === "ADMIN" || access.permissions.includes("media.upload");
  const [filters, setFilters] = useState({ q: name, state: name ? "all" : "active", kind: "" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Asset>();
  const [dirty, setDirty] = useState(false);
  const params = new URLSearchParams({ ...filters, page: String(page) });
  if (!filters.kind) params.delete("kind");
  const { data, error, reload } = useDesk<{ data: Asset[]; total: number }>(`${mediaDesk}?${params}`, true);
  function filter(patch: Partial<typeof filters>) {
    setFilters({ ...filters, ...patch });
    setPage(1);
  }
  return <>
    <PageHeader title="Photos and Files" text="यहाँ की फोटो और वीडियो पेज, गैलरी और टीम में चुने जा सकते हैं।" />
    <div className="space-y-4">
      {upload && <UploadMany onDone={reload} />}
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <SearchBox label="नाम या कैप्शन से खोजें" initial={filters.q} onSearch={(q) => filter({ q })} />
        <Choice label="किस तरह की" value={filters.kind} onChange={(e) => filter({ kind: e.target.value })}
          options={[{ value: "", label: "सभी" }, ...Object.entries(mediaKinds).map(([value, label]) => ({ value, label }))]} />
        <Choice label="कौन सी" value={filters.state} onChange={(e) => filter({ state: e.target.value })} options={states} />
      </div>
      {errorStatus(error) === 403 ? <NoAccess /> : error ? <ErrorState message={errorMessage(error, "फ़ाइलें नहीं खुलीं।")} onRetry={reload} />
        : !data ? <LoadingState /> : data.data.length ? <AssetGrid assets={data.data} onPick={setSelected} /> : <EmptyState title="यहाँ कोई फ़ाइल नहीं है" />}
      {(page > 1 || (data && page * 30 < data.total)) && <div className="flex gap-2">
        <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>पिछला पेज</Button>
        <Button variant="secondary" disabled={!data || page * 30 >= data.total} onClick={() => setPage(page + 1)}>अगला पेज</Button>
      </div>}
    </div>
    <Dialog open={!!selected} onOpenChange={(open) => {
      if (open || (dirty && !window.confirm("बदलाव सहेजे बिना बंद करें?"))) return;
      setDirty(false);
      setSelected(undefined);
    }}>
      {selected && <DialogContent title={mediaKinds[selected.kind]}>
        <Editor key={selected.name} initial={selected} upload={upload} onSaved={reload} dirty={dirty} setDirty={setDirty} />
      </DialogContent>}
    </Dialog>
  </>;
}
