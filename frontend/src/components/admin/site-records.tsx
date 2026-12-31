"use client";

import { useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { controlClass, Field } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import { AssetPicker, Choice, Line, Move, Paragraph, fieldErrors, move, siteDesk, useDesk, type MediaKind } from "./site-fields";

const titles = {
  collections: "विषय संग्रह", tags: "खबरों के टैग", galleries: "फोटो गैलरी",
  videos: "वीडियो", timeline: "उपलब्धियाँ", team: "टीम",
};
type Kind = keyof typeof titles;
type Taxon = { id: number; name: string };
const taxonomies = { categories: "श्रेणियाँ", communities: "समाज", regions: "इलाके", tags: "टैग" };
const collections = { TOPIC: "विषय", KRANTIKARI: "क्रांतिकारी", GALLERY: "फोटो गैलरी" };
const states = { DRAFT: "मसौदा", PUBLISHED: "प्रकाशित", HIDDEN: "छिपा हुआ" };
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

export function RecordsDesk({ sections }: { sections: Kind[] }) {
  const [kind, setKind] = useState(sections[0]);
  return <div className="space-y-4">
    <Choice label="सूची चुनें" value={kind} onChange={(e) => setKind(e.target.value as Kind)} options={sections.map((value) => ({ value, label: titles[value] }))} />
    <RecordList key={kind} kind={kind} />
  </div>;
}

function RecordList({ kind }: { kind: Kind }) {
  const [selected, setSelected] = useState<Row>();
  const [editing, setEditing] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [q, setQ] = useState("");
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
    setGeneration((n) => n + 1);
  }

  return <>
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q); }}>
      <Line label="नाम खोजें" value={q} onChange={(e) => setQ(e.target.value)} />
      <Button type="submit" variant="secondary">खोजें</Button>
      <Button type="button" onClick={() => pick()}>नया जोड़ें</Button>
    </form>
    {errorStatus(failure) === 403 ? <NoAccess /> : failure ? <ErrorState message={errorMessage(failure, "सूची नहीं खुली।")} onRetry={() => { list.reload(); reloadOptions(); }} />
      : !loaded ? <LoadingState /> : loaded.data.length ? <ul className="flex flex-wrap gap-2">
          {loaded.data.map((row) => <li key={byKey(row)}>
            <Button variant="secondary" aria-pressed={selected && byKey(selected) === byKey(row)} onClick={() => pick(row)}>
              {rowName(row)} {row.state ? `· ${states[row.state]}` : row.hidden ? "· छिपा हुआ" : ""}
            </Button>
          </li>)}
        </ul> : <EmptyState title="कोई प्रविष्टि नहीं मिली" />}
    {(page > 1 || loaded?.hasMore) && <div className="flex gap-2">
      <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>पिछला पेज</Button>
      <Button variant="secondary" disabled={!loaded?.hasMore} onClick={() => setPage(page + 1)}>अगला पेज</Button>
    </div>}
    {editing && options && <RecordForm key={generation} kind={kind} row={selected} options={options} onSaved={(saved) => {
      setSelected(saved);
      list.reload();
      reloadOptions();
    }} />}
  </>;
}

function RecordForm({ kind, row, options, onSaved }: { kind: Kind; row?: Row; options: Options; onSaved: (row: Row) => void }) {
  const [saved, setSaved] = useState(row);
  const [kindOfVideo, setVideoKind] = useState(row?.fileName ? "file" : "youtube");
  const [items, setItems] = useState<Item[]>(row?.items ?? []);
  const [files, setFiles] = useState<Record<string, string | null>>({
    coverName: row?.coverName ?? null, fileName: row?.fileName ?? null, posterName: row?.posterName ?? null,
    subtitlesName: row?.subtitlesName ?? null, pictureName: row?.pictureName ?? null,
    evidenceName: row?.evidenceName ?? null, photoName: row?.photoName ?? null,
  });
  const [dirty, setDirty] = useState(false);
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
      onSaved(response.data);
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
  const check = (name: string, label: string, value?: boolean) => <Field label={label} error={errors[name]}>{(p) =>
    <input {...p} type="checkbox" name={name} defaultChecked={value} className="size-11 accent-newspaper-red" />
  }</Field>;

  return <form onSubmit={submit} onChange={() => setDirty(true)} className="space-y-4 border-t border-border pt-4">
    <h2 className="font-heading text-headline-story">{rowName(saved ?? {}) || titles[kind]}</h2>
    <fieldset disabled={busy} className="space-y-3">
      {!dated(kind) && <Line key={saved?.slug ?? "new"} label="पता" name="slug" required={!saved} readOnly={!!saved} value={saved?.slug}
        maxLength={180} error={errors.slug} />}
      {kind === "collections" ? <>
        <Line label="नाम" name="label" defaultValue={row?.label} required error={errors.label} />
        <Choice label="प्रकार" name="type" defaultValue={row?.type ?? "TOPIC"} options={optionList(collections)} />
        <Paragraph label="परिचय" name="intro" defaultValue={row?.intro} error={errors.intro} />
        <Paragraph label="संग्रह खाली हो तो संदेश" name="emptyText" defaultValue={row?.emptyText} error={errors.emptyText} />
        <Line label="क्रम" type="number" name="order" defaultValue={row?.order ?? 0} required error={errors.order} />
        {check("hidden", "संग्रह छिपाएँ", row?.hidden)}
        {(Object.keys(taxonomies) as (keyof typeof taxonomies)[]).map((group) => <Field key={group} label={taxonomies[group]}>
          {(p) => <select {...p} name={group} multiple size={Math.min(6, Math.max(2, options[group].length))}
            className={controlClass} defaultValue={row?.[group]?.map((tag) => String(tag.id))}>
            {options[group].map((tag) => <option className="min-h-11 py-3" key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>}
        </Field>)}
      </> : kind === "tags" ? <Line label="टैग" name="name" defaultValue={row?.name} required error={errors.name} />
        : kind === "galleries" || kind === "videos" ? <>
          <Line label="शीर्षक" name="title" defaultValue={row?.title} required error={errors.title} />
          <Choice label="स्थिति" name="state" defaultValue={row?.state ?? "DRAFT"} options={optionList(states)} error={errors.state} />
          {kind === "galleries" ? <>
            <Choice label="गैलरी संग्रह" name="collectionSlug" defaultValue={row?.collectionSlug ?? ""} options={[
              { value: "", label: "कोई संग्रह नहीं" },
              ...options.collections.filter((entry) => entry.type === "GALLERY").map((entry) => ({ value: entry.slug, label: entry.label })),
            ]} error={errors.collectionSlug} />
            {file("coverName", "मुख्य तस्वीर")}
            {items.map((item, i) => {
              const change = (patch: Partial<Item>) => {
                setItems(items.map((entry, idx) => idx === i ? { ...entry, ...patch } : entry));
                setDirty(true);
              };
              return <fieldset key={i} className="space-y-3 border border-border p-3">
                <legend className="font-bold">तस्वीर {i + 1}</legend>
                <AssetPicker label="तस्वीर" value={item.assetName} onChange={(assetName) => change({ assetName })} error={errors[`items.${i}.assetName`]} />
                <Line label="कैप्शन" value={item.caption} onChange={(e) => change({ caption: e.target.value })} error={errors[`items.${i}.caption`]} />
                <div className="flex flex-wrap gap-2">
                  <Move index={i} length={items.length} label={`तस्वीर ${i + 1}`} onMove={(to) => { setItems(move(items, i, to)); setDirty(true); }} />
                  <Button type="button" variant="text" onClick={() => { setItems(items.filter((_, idx) => idx !== i)); setDirty(true); }}>हटाएँ</Button>
                </div>
              </fieldset>;
            })}
            <Button type="button" variant="secondary" onClick={() => { setItems([...items, { assetName: null, caption: "" }]); setDirty(true); }}>तस्वीर जोड़ें</Button>
          </> : <>
            <Choice label="वीडियो का स्रोत" value={kindOfVideo} onChange={(e) => setVideoKind(e.target.value)}
              options={[{ value: "youtube", label: "YouTube" }, { value: "file", label: "अपलोड किया वीडियो" }]} />
            {kindOfVideo === "youtube" ? <Line label="YouTube लिंक" name="youtube" type="url" defaultValue={row?.youtubeId ? `https://youtu.be/${row.youtubeId}` : ""} required error={errors.youtube} />
              : <>{file("fileName", "वीडियो फ़ाइल", "VIDEO")}{file("subtitlesName", "उपशीर्षक", "SUBTITLE")}</>}
            {file("posterName", "वीडियो की तस्वीर")}
          </>}
        </> : kind === "timeline" ? <>
          <Line label="तारीख या साल" name="date" placeholder="2026-12-31" defaultValue={row?.date} required error={errors.date} />
          <Line label="शीर्षक" name="title" defaultValue={row?.title} required error={errors.title} />
          <Paragraph label="विवरण" name="text" defaultValue={row?.text} required error={errors.text} />
          {file("pictureName", "तस्वीर")}
          <Paragraph label="प्रमाण का विवरण (निजी)" name="evidenceText" defaultValue={row?.evidenceText} error={errors.evidenceText} />
          {file("evidenceName", "प्रमाण फ़ाइल (निजी)", "EVIDENCE")}
          {check("confirmed", "पुष्टि करके प्रकाशित करें", !!row?.confirmedAt)}
        </> : <>
          <Line label="नाम" name="name" defaultValue={row?.name} required error={errors.name} />
          <Line label="भूमिका" name="role" defaultValue={row?.role} required error={errors.role} />
          <Line label="कब से (तारीख या साल)" name="from" defaultValue={row?.from} error={errors.from} />
          <Line label="कब तक (तारीख या साल)" name="to" defaultValue={row?.to} error={errors.to} />
          {file("photoName", "तस्वीर")}
          <Paragraph label="परिचय" name="bio" defaultValue={row?.bio} error={errors.bio} />
          <Line label="क्रम" name="order" type="number" defaultValue={row?.order ?? 0} required error={errors.order} />
          {check("confirmed", "पुष्टि करके प्रकाशित करें", !!row?.confirmedAt)}
        </>}
      <Button type="submit" disabled={busy || (!!saved && !dirty)}>सहेजें</Button>
    </fieldset>
    {busy && <p role="status">सहेज रहे हैं…</p>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {ok && <Notice tone="success">बदलाव सहेजे गए।</Notice>}
  </form>;
}
