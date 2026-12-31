"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { ContentBody } from "@/components/azt/site-content";
import { HomeBlocks, type HomeData } from "@/components/azt/home-blocks";
import SiteFooter from "@/components/shell/site-footer";
import SiteNav from "@/components/shell/site-nav";
import { Button } from "@/components/ui/button";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { homeDefaults } from "@/lib/home-blocks";
import { loadHomeData } from "@/lib/home-data";
import { formatDate } from "@/lib/issues";
import { emptySeo, mediaUrl } from "@/lib/site-content";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import { DocumentFields, type Payload, type Section } from "./site-document-fields";
import { Choice, Line, fieldErrors, ist, siteDesk, useDesk } from "./site-fields";

type Revision = { id: number; version: number; payload: Payload; state: "DRAFT" | "LIVE" | "ARCHIVED"; activateAt: string | null; deactivateAt: string | null; scheduleError?: string | null; createdAt: string };
type History = { version: number; revisions: Revision[] };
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
      <iframe title="प्रकाशन की झलक" className="mx-auto block h-[36rem] border border-border"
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
      setMessage(action === "save" ? "मसौदा सहेजा गया।" : data.revision.state === "LIVE" ? "सामग्री प्रकाशित हुई।" : "प्रकाशन का समय तय हो गया।");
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
    <section className="space-y-3 border-t border-border pt-4">
      <h2 className="font-heading text-headline-story">प्रकाशन और पुराने बदलाव</h2>
      {history.revisions.length ? <>
        <Choice label="प्रति चुनें" value={selection ?? ""} onChange={(e) => setSelection(Number(e.target.value) || undefined)} options={[
          { value: "", label: "चुनें" },
          ...history.revisions.map((row) => ({
            value: String(row.id),
            label: `${row.version} · ${row.state === "LIVE" ? "प्रकाशित" : row.state === "ARCHIVED" ? "पुरानी प्रति" : row.activateAt ? "समय तय" : "मसौदा"} · ${formatDate(row.activateAt ?? row.createdAt, { dateStyle: "short", timeStyle: "short" })}`,
          })),
        ]} />
        {selected?.scheduleError && <Notice tone="error">{selected.scheduleError}</Notice>}
        {selected && <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => {
            if (dirty && !window.confirm("सहेजे बिना दूसरी प्रति खोलें?")) return;
            setValue(selected.payload);
            setEditKey((n) => n + 1);
            setDirty(false);
            setPreview(undefined);
          }}>प्रति खोलें</Button>
        </div>}
        {selected && (historical || (selected.state === "DRAFT" && !selected.activateAt)) && <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Line label="प्रकाशन का समय (भारतीय समय, खाली हो तो अभी)" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} error={errors.activateAt} />
            <Line label="प्रकाशन हटने का समय (भारतीय समय)" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} error={errors.deactivateAt} />
          </div>
          <Button disabled={busy || dirty} onClick={() => {
            if (window.confirm("चुनी हुई प्रति प्रकाशित करें?")) void command(historical ? "rollback" : "activate");
          }}>{historical ? "पुरानी प्रति प्रकाशित करें" : start ? "समय तय करें" : "अभी प्रकाशित करें"}</Button>
        </div>}
      </> : <EmptyState title="अभी कोई मसौदा नहीं है" />}
      <Button variant="text" disabled={busy} onClick={() => {
        if (dirty && !window.confirm("सहेजे बिना नई जानकारी खोलें?")) return;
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
      }}>फिर से लोड करें</Button>
    </section>
    {busy && <p role="status">काम चल रहा है…</p>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {message && <Notice tone="success">{message}</Notice>}
  </div>;
}
