"use client";

import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Checkbox } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import { AssetPicker, AssetThumb, Choice, Line, ListTabs, Move, Paragraph, SearchBox, fieldErrors, move, siteDesk, useDesk, type MediaKind } from "./site-fields";

const titles = {
  collections: "Category", tags: "Story tags", galleries: "Photo gallery",
  videos: "Video", timeline: "Achievements", team: "Team",
};
type Kind = keyof typeof titles;
type Taxon = { id: number; name: string };
const taxonomies = { categories: "Categories", communities: "Community", regions: "Regions", tags: "Tags" };
const collections = { TOPIC: "Category", KRANTIKARI: "Krantikari collection", GALLERY: "Photo gallery" };
const states = { DRAFT: "Draft", PUBLISHED: "Published", HIDDEN: "Hidden" };
type Options = Record<keyof typeof taxonomies, Taxon[]> & {
  collections: { slug: string; label: string; type: string }[];
};
type Item = { assetName: string | null; caption: string };
type Row = Partial<Record<keyof typeof taxonomies, Taxon[]>> & {
  id?: number; slug?: string; version?: number; title?: string; label?: string; name?: string;
  type?: keyof typeof collections; intro?: string; order?: number; hidden?: boolean; emptyText?: string;
  state?: keyof typeof states; collectionSlug?: string; coverName?: string; items?: Item[];
  youtubeId?: string; fileName?: string; posterName?: string; subtitlesName?: string;
  date?: string; text?: string; pictureName?: string; evidenceText?: string; evidenceName?: string;
  confirmedAt?: string; role?: string; from?: string; to?: string; photoName?: string; bio?: string;
};
const optionList = (values: Record<string, string>) => Object.entries(values).map(([value, label]) => ({ value, label }));
const rowName = (row: Row) => row.title || row.label || row.name || row.slug;
const byKey = (row: Row) => row.slug ?? String(row.id);
const dated = (kind: Kind) => kind === "timeline" || kind === "team";

const thumbs = (row: Row) => row.coverName ?? row.posterName ?? row.pictureName ?? row.photoName;
const statusOf = (kind: Kind, row: Row) => kind === "tags" ? null
  : row.state ? <StatusChip status={row.state === "PUBLISHED" ? "published" : row.state === "DRAFT" ? "draft" : "withdrawn"}>{states[row.state]}</StatusChip>
    : dated(kind) ? <StatusChip status={row.confirmedAt ? "published" : "draft"} />
      : row.hidden ? <StatusChip status="withdrawn">Hidden</StatusChip> : null;

export function RecordsDesk({ sections }: { sections: Kind[] }) {
  return <Suspense fallback={<LoadingState />}><Records sections={sections} /></Suspense>;
}

function Records({ sections }: { sections: Kind[] }) {
  const asked = useSearchParams().get("list");
  const kind = sections.find((value) => value === asked) ?? sections[0];
  return <>
    <ListTabs label="Choose list" param="list" current={kind} options={sections.map((value) => ({ value, label: titles[value] }))} />
    <div className="space-y-4"><RecordList key={kind} kind={kind} /></div>
  </>;
}

function RecordList({ kind }: { kind: Kind }) {
  const [selected, setSelected] = useState<Row>();
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const key = `${siteDesk}/${kind}?q=${encodeURIComponent(search)}&page=${page}`;
  const { data: options, error: optionsError, reload: reloadOptions } = useDesk<Options>(`${siteDesk}/options`);
  const list = useDesk<{ data: Row[]; hasMore: boolean }>(key, true);
  const loaded = list.data;
  const failure = list.error ?? optionsError;

  function pick(row?: Row) {
    setSelected(row);
    setEditing(true);
  }
  function back() {
    if (dirty && !window.confirm("बदलाव save किए बिना list पर जाना चाहते हैं?")) return;
    setDirty(false);
    setEditing(false);
  }

  if (editing && options) return <>
    <Button variant="secondary" onClick={back}><ArrowLeft aria-hidden className="size-5" />{titles[kind]} list</Button>
    <RecordForm kind={kind} row={selected} options={options} dirty={dirty} setDirty={setDirty} onSaved={() => {
      list.reload();
      reloadOptions();
    }} />
  </>;
  return <>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="w-full sm:w-96"><SearchBox label="Search by name" onSearch={(q) => { setPage(1); setSearch(q); }} /></div>
      <Button disabled={!options} onClick={() => pick()}><Plus aria-hidden className="size-5" />Add new</Button>
    </div>
    {errorStatus(failure) === 403 ? <NoAccess /> : failure ? <ErrorState message={errorMessage(failure, "सूची नहीं खुली।")} onRetry={() => { list.reload(); reloadOptions(); }} />
      : !loaded ? <LoadingState /> : loaded.data.length ? <ul className="divide-y divide-border border border-border-dark bg-paper">
          {loaded.data.map((row) => <li key={byKey(row)}>
            <button type="button" disabled={!options} onClick={() => pick(row)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-cream-dark">
              {thumbs(row) && <span className="w-16 shrink-0"><AssetThumb asset={{ name: thumbs(row)!, kind: "IMAGE" }} /></span>}
              <span className="min-w-0 flex-1"><span className="block font-semibold wrap-anywhere">{rowName(row)}</span>
                {(row.date || row.role) && <span className="text-meta text-muted">{row.date || row.role}</span>}</span>
              {statusOf(kind, row)}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
            </button>
          </li>)}
        </ul> : <EmptyState title={search ? "No matching items" : "No items yet"} text={search ? undefined : "“नया जोड़ें” दबाकर शुरू करें।"} />}
    {(page > 1 || loaded?.hasMore) && <div className="flex gap-2">
      <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous page</Button>
      <Button variant="secondary" disabled={!loaded?.hasMore} onClick={() => setPage(page + 1)}>Next page</Button>
    </div>}
  </>;
}

function RecordForm({ kind, row, options, onSaved, dirty, setDirty }: { kind: Kind; row?: Row; options: Options; onSaved: () => void; dirty: boolean; setDirty: (dirty: boolean) => void }) {
  const [saved, setSaved] = useState(row);
  const [kindOfVideo, setVideoKind] = useState(row?.fileName ? "file" : "youtube");
  const [items, setItems] = useState<Item[]>(row?.items ?? []);
  const [files, setFiles] = useState<Record<string, string | null>>({
    coverName: row?.coverName ?? null, fileName: row?.fileName ?? null, posterName: row?.posterName ?? null,
    subtitlesName: row?.subtitlesName ?? null, pictureName: row?.pictureName ?? null,
    evidenceName: row?.evidenceName ?? null, photoName: row?.photoName ?? null,
  });
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [warning, setWarning] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  useUnsaved(dirty);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const text = (...names: string[]) => Object.fromEntries(names.map((name) => [name, read(name)]));
    const expectedVersion = saved?.version ?? 0;
    const order = Number(read("order"));
    const confirmed = form.has("confirmed");
    const state = read("state");
    const input = kind === "tags" ? text("name") : { expectedVersion, ...(
      kind === "collections" ? {
        ...text("label", "type", "intro", "emptyText"), order, hidden: form.has("hidden"),
        ...Object.fromEntries([["categoryIds", "categories"], ["communityIds", "communities"], ["regionIds", "regions"], ["tagIds", "tags"]]
          .map(([dest, source]) => [dest, form.getAll(source).map(Number)])),
      } : kind === "galleries" ? {
        ...text("title"), state, collectionSlug: read("collectionSlug") || null, coverName: files.coverName, items,
      } : kind === "videos" ? {
        ...text("title"), state, youtube: kindOfVideo === "youtube" ? read("youtube") : null,
        fileName: kindOfVideo === "file" ? files.fileName : null, posterName: files.posterName,
        subtitlesName: kindOfVideo === "file" ? files.subtitlesName : null,
      } : kind === "timeline" ? {
        ...text("date", "title", "text", "evidenceText"), pictureName: files.pictureName, evidenceName: files.evidenceName, confirmed,
      } : {
        ...text("name", "role", "bio"), from: read("from") || null, to: read("to") || null, photoName: files.photoName, confirmed, order,
      }) };
    if (kind === "galleries" && items.some((item) => !item.assetName)) {
      setErrors(Object.fromEntries(items.flatMap((item, i) => item.assetName ? [] : [[`items.${i}.assetName`, "तस्वीर चुनें।"]])));
      focusFirstInvalid();
      return;
    }
    const key = saved ? byKey(saved) : dated(kind) ? "0" : read("slug").normalize();
    setBusy(true);
    setOk(false);
    setWarning("");
    setErrors({});
    try {
      const response = await api.put<{ data: Row }>(`${siteDesk}/${kind}/${encodeURIComponent(key)}`, input, { stay: true });
      setSaved(response.data);
      setDirty(false);
      setOk(true);
      onSaved();
    } catch (error) {
      setWarning(errorMessage(error, "सहेजा नहीं जा सका।"));
      setErrors(fieldErrors(error));
      focusFirstInvalid();
    } finally {
      setBusy(false);
    }
  }

  const file = (name: string, label: string, kind?: MediaKind) => <AssetPicker label={label} kind={kind} value={files[name]}
    error={errors[name]} onChange={(value) => { setFiles({ ...files, [name]: value }); setDirty(true); }} />;
  const check = (name: string, label: string, value?: boolean) => <div>
    <Checkbox label={label} name={name} defaultChecked={value} aria-invalid={errors[name] ? true : undefined} onCheckedChange={() => setDirty(true)} />
    {errors[name] && <p role="alert" className="text-newspaper-red">{errors[name]}</p>}
  </div>;

  return <form onSubmit={submit} onChange={() => setDirty(true)} className="max-w-3xl space-y-4">
    <h2 className="font-heading text-headline-story">{rowName(saved ?? {}) || `Add new · ${titles[kind]}`}</h2>
    <fieldset disabled={busy} className="space-y-3">
      {!dated(kind) && <Line key={saved?.slug ?? "new"} label="Web address name (e.g. holi-2026)" name="slug" required={!saved} readOnly={!!saved} value={saved?.slug}
        maxLength={180} error={errors.slug} />}
      {kind === "collections" ? <>
        <Line label="Name" name="label" defaultValue={row?.label} required error={errors.label} />
        <Choice label="Type" name="type" defaultValue={row?.type ?? "TOPIC"} options={optionList(collections)} />
        <Paragraph label="Introduction" name="intro" defaultValue={row?.intro} error={errors.intro} />
        <Paragraph label="Message when there are no stories" name="emptyText" defaultValue={row?.emptyText} error={errors.emptyText} />
        <Line label="Display order (lowest first)" type="number" name="order" defaultValue={row?.order ?? 0} required error={errors.order} />
        {check("hidden", "Hide from website", row?.hidden)}
        <p className="text-muted">नीचे चुने हुए समाज, इलाके, श्रेणी या टैग की खबरें इस विषय में अपने आप आएँगी।</p>
        {(Object.keys(taxonomies) as (keyof typeof taxonomies)[]).filter((group) => options[group].length).map((group) => <fieldset key={group}>
          <legend className="text-ui font-bold">{taxonomies[group]}</legend>
          <div className="grid max-h-60 grid-cols-2 gap-x-4 overflow-y-auto border border-border px-3 sm:grid-cols-3">
            {options[group].map((tag) => <label key={tag.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name={group} value={tag.id} defaultChecked={row?.[group]?.some((entry) => entry.id === tag.id)} className="size-5 shrink-0 accent-newspaper-red" />{tag.name}
            </label>)}
          </div>
        </fieldset>)}
      </> : kind === "tags" ? <Line label="Tags" name="name" defaultValue={row?.name} required error={errors.name} />
        : kind === "galleries" || kind === "videos" ? <>
          <Line label="Title" name="title" defaultValue={row?.title} required error={errors.title} />
          <Choice label="Status" name="state" defaultValue={row?.state ?? "DRAFT"} options={optionList(states)} error={errors.state} />
          {kind === "galleries" ? <>
            <Choice label="Gallery group" name="collectionSlug" defaultValue={row?.collectionSlug ?? ""} options={[
              { value: "", label: "None" },
              ...options.collections.filter((entry) => entry.type === "GALLERY").map((entry) => ({ value: entry.slug, label: entry.label })),
            ]} error={errors.collectionSlug} />
            {file("coverName", "Main photo")}
            {items.map((item, i) => {
              const change = (patch: Partial<Item>) => {
                setItems(items.map((entry, idx) => idx === i ? { ...entry, ...patch } : entry));
                setDirty(true);
              };
              return <fieldset key={i} className="space-y-3 border border-border p-3">
                <legend className="font-bold">Photo {i + 1}</legend>
                <AssetPicker label="Photo" value={item.assetName} onChange={(assetName) => change({ assetName })} error={errors[`items.${i}.assetName`]} />
                <Line label="Caption" value={item.caption} onChange={(e) => change({ caption: e.target.value })} error={errors[`items.${i}.caption`]} />
                <div className="flex flex-wrap gap-2">
                  <Move index={i} length={items.length} label={`Photo ${i + 1}`} onMove={(to) => { setItems(move(items, i, to)); setDirty(true); }} />
                  <Button type="button" variant="text" onClick={() => { setItems(items.filter((_, idx) => idx !== i)); setDirty(true); }}>Remove</Button>
                </div>
              </fieldset>;
            })}
            <Button type="button" variant="secondary" onClick={() => { setItems([...items, { assetName: null, caption: "" }]); setDirty(true); }}>Add photo</Button>
          </> : <>
            <Choice label="Video source" value={kindOfVideo} onChange={(e) => setVideoKind(e.target.value)}
              options={[{ value: "youtube", label: "YouTube" }, { value: "file", label: "Uploaded video" }]} />
            {kindOfVideo === "youtube" ? <Line label="YouTube link" name="youtube" type="url" defaultValue={row?.youtubeId ? `https://youtu.be/${row.youtubeId}` : ""} required error={errors.youtube} />
              : <>{file("fileName", "Video file", "VIDEO")}{file("subtitlesName", "Subtitles", "SUBTITLE")}</>}
            {file("posterName", "Video cover image")}
          </>}
        </> : kind === "timeline" ? <>
          <Line label="Date or year" name="date" placeholder="2026-12-31" defaultValue={row?.date} required error={errors.date} />
          <Line label="Title" name="title" defaultValue={row?.title} required error={errors.title} />
          <Paragraph label="Description" name="text" defaultValue={row?.text} required error={errors.text} />
          {file("pictureName", "Photo")}
          <Paragraph label="Evidence details (staff only)" name="evidenceText" defaultValue={row?.evidenceText} error={errors.evidenceText} />
          {file("evidenceName", "Evidence PDF (staff only)", "EVIDENCE")}
          {check("confirmed", "Confirm and show on website", !!row?.confirmedAt)}
        </> : <>
          <Line label="Name" name="name" defaultValue={row?.name} required error={errors.name} />
          <Line label="Role" name="role" defaultValue={row?.role} required error={errors.role} />
          <Line label="From (date or year)" name="from" defaultValue={row?.from} error={errors.from} />
          <Line label="To (date or year)" name="to" defaultValue={row?.to} error={errors.to} />
          {file("photoName", "Photo")}
          <Paragraph label="Introduction" name="bio" defaultValue={row?.bio} error={errors.bio} />
          <Line label="Display order (lowest first)" name="order" type="number" defaultValue={row?.order ?? 0} required error={errors.order} />
          {check("confirmed", "Confirm and show on website", !!row?.confirmedAt)}
        </>}
      <div><Button type="submit" disabled={busy || (!!saved && !dirty)}>Save</Button></div>
    </fieldset>
    {busy && <p role="status">बदलाव save हो रहे हैं…</p>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {ok && <Notice tone="success">बदलाव सहेजे गए।</Notice>}
  </form>;
}
