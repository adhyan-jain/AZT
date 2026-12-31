"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { ContentBody } from "@/components/azt/site-content";
import { HomeBlocks, type HomeData } from "@/components/azt/home-blocks";
import SiteFooter from "@/components/shell/site-footer";
import SiteNav from "@/components/shell/site-nav";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { homeDefaults } from "@/lib/home-blocks";
import { loadHomeData } from "@/lib/home-data";
import { formatDateTime } from "@/lib/issues";
import { emptySeo, mediaUrl } from "@/lib/site-content";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import { DocumentFields, type Payload, type Section } from "./site-document-fields";
import { Choice, Line, fieldErrors, ist, siteDesk, useDesk } from "./site-fields";

type Revision = { id: number; version: number; payload: Payload; state: "DRAFT" | "LIVE" | "ARCHIVED"; activateAt: string | null; deactivateAt: string | null; scheduleError?: string | null; createdAt: string };
type History = { version: number; revisions: Revision[] };
// The version the site started with is live "since 1970".
const when = (row: Revision) => row.activateAt && +new Date(row.activateAt) === 0 ? "शुरुआती रूप" : formatDateTime(row.activateAt ?? row.createdAt);
const blank: Record<Section, Payload> = {
  home: { blocks: homeDefaults }, menus: { groups: [] }, footer: { description: "", groups: [] },
  notice: { text: "", start: null, end: null }, social: { links: [] }, seo: emptySeo,
  publication: { title: "", description: "", details: "" }, page: { title: "", body: "", seo: emptySeo },
};

function PreviewFrame({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState("phone");
  const [body, setBody] = useState<HTMLElement>();
  return <section aria-label="झलक" className="space-y-3 border border-border p-3">
    <Choice label="झलक का आकार" value={width} onChange={(e) => setWidth(e.target.value)}
      options={[{ value: "phone", label: "फ़ोन" }, { value: "desktop", label: "डेस्कटॉप" }]} />
    <div className="overflow-x-auto">
      <iframe title="झलक" className="mx-auto block h-[36rem] border border-border"
        style={{ width: width === "phone" ? "360px" : "1100px", maxWidth: width === "phone" ? "100%" : undefined }}
        srcDoc='<!doctype html><html lang="hi"><head><meta charset="utf-8"></head><body></body></html>'
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          if (!doc) return;
          doc.documentElement.className = document.documentElement.className;
          doc.body.className = document.body.className;
          for (const node of document.querySelectorAll("style, link[rel=stylesheet]")) doc.head.append(node.cloneNode(true));
          setBody(doc.body);
        }} />
      {body && createPortal(children, body)}
    </div>
  </section>;
}

function Preview({ section, value, data, now }: { section: Section; value: Payload; data?: HomeData; now: number }) {
  return <PreviewFrame>
    {section === "menus" ? <SiteNav groups={value.groups} />
      : section === "footer" ? <SiteFooter footer={{ description: value.description ?? "", groups: value.groups ?? [] }} />
      : section === "social" ? <SiteFooter social={value.links} />
      : section === "home" && data ? <div className="page-wrap py-4"><HomeBlocks blocks={value.blocks ?? []} data={data} now={now} /></div>
      : <div className="page-wrap space-y-3 py-4">
          {value.title && <h1 className="font-heading text-headline-lead">{value.title}</h1>}
          {value.description && <p>{value.description}</p>}
          {value.text && <Notice tone="info">{value.text}</Notice>}
          {value.shareText && <p>{value.shareText}</p>}
          {value.picture && <ContentBody body={`<img src="${mediaUrl(value.picture)}" alt="">`} />}
          <ContentBody body={value.body ?? value.details ?? ""} />
        </div>}
  </PreviewFrame>;
}

export function RevisionDesk({ section, slug, onSaved }: { section: Section; slug: string; onSaved?: () => void }) {
  const path = `${siteDesk}/${section === "page" ? "pages" : "documents"}/${encodeURIComponent(slug)}`;
  const { data, error, reload } = useDesk<History>(path);
  if (errorStatus(error) === 403) return <NoAccess />;
  if (error) return <ErrorState message={errorMessage(error, "पुराने बदलाव नहीं खुले।")} onRetry={reload} />;
  if (!data) return <LoadingState />;
  return <EditRevision key={path} path={path} section={section} initial={data} onSaved={onSaved} />;
}

function EditRevision({ path, section, initial, onSaved }: { path: string; section: Section; initial: History; onSaved?: () => void }) {
  const [history, setHistory] = useState(initial);
  const [value, setValue] = useState<Payload>(initial.revisions[0]?.payload ?? blank[section]);
  const [editKey, setEditKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [preview, setPreview] = useState<{ value: Payload; data?: HomeData; now: number }>();
  const [selection, setSelection] = useState(initial.revisions.find((row) => row.state === "DRAFT" && !row.activateAt)?.id);
  const selected = history.revisions.find((row) => row.id === selection);
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const historical = selected?.state === "ARCHIVED" || (selected?.state === "LIVE" && !!selected.deactivateAt && Date.parse(selected.deactivateAt) <= loadedAt);
  useUnsaved(dirty);

  function showError(error: unknown) {
    setWarning(errorMessage(error, "यह काम पूरा नहीं हुआ।"));
    setErrors(fieldErrors(error));
    focusFirstInvalid();
  }

  async function command(action: "save" | "preview" | "activate" | "rollback") {
    setWarning("");
    setMessage("");
    setErrors({});
    setBusy(true);
    try {
      if (action === "preview") {
        const { data } = await api.post<{ data: Payload }>(`${path}/preview`, { payload: value });
        setPreview({ value: data, now: Date.now(), data: data.blocks ? await loadHomeData(data.blocks) : undefined });
        return;
      }
      const options = { stay: true };
      const expectedVersion = history.version;
      const body = { expectedVersion, revisionId: selection, activateAt: ist(start), deactivateAt: ist(end) };
      const { data } = action === "save"
        ? await api.put<{ data: { version: number; revision: Revision } }>(path, { expectedVersion, payload: value }, options)
        : await api.post<{ data: { version: number; revision: Revision } }>(`${path}/${action}`, body, options);
      const fresh = await api.get<{ data: History }>(path, options).then((response) => response.data, () => null);
      setHistory(fresh ?? { version: data.version, revisions: [data.revision, ...history.revisions] });
      setSelection(data.revision.id);
      if (action === "save") {
        setValue(data.revision.payload);
        setEditKey((n) => n + 1);
        setDirty(false);
      }
      setMessage(action === "save" ? "मसौदा सहेजा गया।" : data.revision.state === "LIVE" ? "प्रकाशित हो गया। अब यह वेबसाइट पर दिख रहा है।" : "प्रकाशन का समय तय हो गया।");
      onSaved?.();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-5">
    <form onSubmit={(e) => { e.preventDefault(); void command("save"); }} className="space-y-4">
      <fieldset disabled={busy} className="space-y-3">
        <DocumentFields key={editKey} section={section} value={value} errors={errors} set={(data) => {
          setValue(data);
          setDirty(true);
          setPreview(undefined);
        }} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!dirty}>मसौदा सहेजें</Button>
          <Button type="button" variant="secondary" onClick={() => void command("preview")}>झलक देखें</Button>
        </div>
      </fieldset>
    </form>
    {preview && <Preview section={section} {...preview} />}
    {selected && (historical || (selected.state === "DRAFT" && !selected.activateAt)) && <section className="space-y-3 border-t-2 border-charcoal pt-4">
      <h2 className="font-heading text-headline-story">{historical ? "पुराना बदलाव वापस लाएँ" : "वेबसाइट पर दिखाएँ"}</h2>
      <p className="text-muted">{dirty ? "पहले मसौदा सहेजें, फिर प्रकाशित करें।" : historical ? `${when(selected)} वाला बदलाव फिर से वेबसाइट पर लग जाएगा।` : "मसौदा सहेज लिया है। प्रकाशित करने पर यह वेबसाइट पर दिखेगा।"}</p>
      <details open={errors.activateAt || errors.deactivateAt ? true : undefined}>
        <summary className="min-h-11 cursor-pointer py-2 font-bold">समय तय करें</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <Line label="कब से दिखे (खाली हो तो अभी से)" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} error={errors.activateAt} />
          <Line label="कब हटे (खाली हो तो कभी नहीं)" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} error={errors.deactivateAt} />
        </div>
      </details>
      <Button disabled={busy || dirty} onClick={() => {
        if (window.confirm(start ? "तय समय पर प्रकाशित करें?" : "अभी वेबसाइट पर प्रकाशित करें?")) void command(historical ? "rollback" : "activate");
      }}>{start ? "समय तय करें" : "अभी प्रकाशित करें"}</Button>
    </section>}
    {selected?.scheduleError && <Notice tone="error">{selected.scheduleError}</Notice>}
    {busy && <p role="status">काम चल रहा है…</p>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {message && <Notice tone="success">{message}</Notice>}
    {!!history.revisions.length && <details className="border-t border-border pt-2">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">पुराने बदलाव</summary>
      <ul className="divide-y divide-border border border-border-dark bg-paper">{history.revisions.map((row) => <li key={row.id} className="flex flex-wrap items-center gap-3 p-3">
        <span className="min-w-40 flex-1">{when(row)}</span>
        <StatusChip status={row.state === "LIVE" ? "published" : row.state === "ARCHIVED" ? "withdrawn" : row.activateAt ? "scheduled" : "draft"}>{row.state === "ARCHIVED" ? "पुराना" : undefined}</StatusChip>
        <Button variant="secondary" disabled={busy} aria-pressed={row.id === selection} onClick={() => {
          if (dirty && !window.confirm("बदलाव सहेजे बिना इसे खोलें?")) return;
          setSelection(row.id);
          setValue(row.payload);
          setEditKey((n) => n + 1);
          setDirty(false);
          setPreview(undefined);
          window.scrollTo({ top: 0 });
        }}>खोलें</Button>
      </li>)}</ul>
      <Button variant="text" disabled={busy} onClick={() => {
        if (dirty && !window.confirm("बदलाव सहेजे बिना नई जानकारी लाएँ?")) return;
        setBusy(true);
        void api.get<{ data: History }>(path, { stay: true }).then(({ data }) => {
          setHistory(data);
          setLoadedAt(Date.now());
          setSelection(data.revisions[0]?.id);
          setValue(data.revisions[0]?.payload ?? blank[section]);
          setEditKey((n) => n + 1);
          setDirty(false);
          setWarning("");
          setPreview(undefined);
        }, showError).finally(() => setBusy(false));
      }}>सूची ताज़ा करें</Button>
    </details>}
  </div>;
}
