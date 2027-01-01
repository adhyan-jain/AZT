"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import type { HomeData } from "@/lib/home-content";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { homeDefaults } from "@/lib/home-blocks";
import { loadHomeData } from "@/lib/home-data";
import { formatDateTime } from "@/lib/issues";
import { defaultFooter, menuGroups, site } from "@/lib/nav";
import { publicationBrand } from "@/lib/publication";
import { emptySeo, type SiteContent } from "@/lib/site-content";
import { focusFirstInvalid, useUnsaved } from "@/lib/use-unsaved";
import { DocumentFields, type Payload, type Section } from "./site-document-fields";
import { Line, fieldErrors, ist, siteDesk, useDesk } from "./site-fields";

type Revision = { id: number; version: number; payload: Payload; state: "DRAFT" | "LIVE" | "ARCHIVED"; activateAt: string | null; deactivateAt: string | null; scheduleError?: string | null; createdAt: string };
type History = { version: number; revisions: Revision[] };
// The version the site started with is live "since 1970".
const when = (row: Revision) => row.activateAt && +new Date(row.activateAt) === 0 ? "First version" : formatDateTime(row.activateAt ?? row.createdAt);
const blank: Record<Section, Payload> = {
  home: { blocks: homeDefaults, stories: [] }, menus: { groups: menuGroups() }, footer: defaultFooter(site),
  notice: { text: "", start: null, end: null }, social: { links: [] }, seo: emptySeo,
  publication: { title: site.name, tagline: site.tagline, description: site.description, details: "" }, page: { title: "", body: "", seo: emptySeo },
};

const SitePreview = dynamic(() => import("./site-preview"), { loading: () => <LoadingState /> });

export function RevisionDesk({ section, slug, onSaved }: { section: Section; slug: string; onSaved?: () => void }) {
  const path = `${siteDesk}/${section === "page" ? "pages" : "documents"}/${encodeURIComponent(slug)}`;
  const { data, error, reload } = useDesk<History>(path);
  const needsFooterDefaults = section === "footer" && !!data && !data.revisions.length;
  const live = useDesk<SiteContent>(needsFooterDefaults ? "/api/site" : "");
  if (errorStatus(error) === 403) return <NoAccess />;
  if (error) return <ErrorState message={errorMessage(error, "पुराने बदलाव नहीं खुले।")} onRetry={reload} />;
  if (!data) return <LoadingState />;
  if (needsFooterDefaults && live.error) return <ErrorState message={errorMessage(live.error, "Footer की जानकारी नहीं खुली।")} onRetry={live.reload} />;
  if (needsFooterDefaults && !live.data) return <LoadingState />;
  const defaults = needsFooterDefaults ? defaultFooter(publicationBrand(live.data?.publication)) : blank[section];
  return <EditRevision key={path} path={path} section={section} initial={data} defaults={defaults} onSaved={onSaved} />;
}

function EditRevision({ path, section, initial, defaults, onSaved }: { path: string; section: Section; initial: History; defaults: Payload; onSaved?: () => void }) {
  const [history, setHistory] = useState(initial);
  const editorValue = (payload = defaults) => section === "menus" ? { groups: menuGroups(payload.groups) } : payload;
  const [value, setValue] = useState<Payload>(() => editorValue(initial.revisions[0]?.payload));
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
        setPreview({ value: data, now: Date.now(), data: data.blocks ? await loadHomeData(data.blocks, data.stories) : undefined });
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
          <Button type="submit" disabled={!dirty}>Save draft</Button>
          <Button type="button" variant="secondary" onClick={() => void command("preview")}>Preview</Button>
        </div>
      </fieldset>
    </form>
    {preview && <SitePreview section={section} {...preview} />}
    {selected && (historical || (selected.state === "DRAFT" && !selected.activateAt)) && <section className="space-y-3 border-t-2 border-charcoal pt-4">
      <h2 className="font-heading text-headline-story">{historical ? "Restore previous revision" : "Publish on website"}</h2>
      <p className="text-muted">{dirty ? "पहले मसौदा सहेजें, फिर प्रकाशित करें।" : historical ? `${when(selected)} वाला बदलाव फिर से वेबसाइट पर लग जाएगा।` : "मसौदा सहेज लिया है। प्रकाशित करने पर यह वेबसाइट पर दिखेगा।"}</p>
      <details open={errors.activateAt || errors.deactivateAt ? true : undefined}>
        <summary className="min-h-11 cursor-pointer py-2 font-bold">Schedule</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <Line label="Start time (blank to start now)" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} error={errors.activateAt} />
          <Line label="End time (blank to keep published)" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} error={errors.deactivateAt} />
        </div>
      </details>
      <Button disabled={busy || dirty} onClick={() => {
        if (window.confirm(start ? "Schedule चुनने पर draft तय समय पर publish होगा। आगे बढ़ें?" : "Publish now चुनने पर draft तुरंत website पर दिखेगा। आगे बढ़ें?")) void command(historical ? "rollback" : "activate");
      }}>{start ? "Schedule" : "Publish now"}</Button>
    </section>}
    {selected?.scheduleError && <Notice tone="error">{selected.scheduleError}</Notice>}
    {busy && <p role="status">काम चल रहा है…</p>}
    {warning && <Notice tone="error">{warning}</Notice>}
    {message && <Notice tone="success">{message}</Notice>}
    {!!history.revisions.length && <details className="border-t border-border pt-2">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">Revision history</summary>
      <ul className="divide-y divide-border border border-border-dark bg-paper">{history.revisions.map((row) => <li key={row.id} className="flex flex-wrap items-center gap-3 p-3">
        <span className="min-w-40 flex-1">{when(row)}</span>
        <StatusChip status={row.state === "LIVE" ? "published" : row.state === "ARCHIVED" ? "withdrawn" : row.activateAt ? "scheduled" : "draft"}>{row.state === "ARCHIVED" ? "Previous version" : undefined}</StatusChip>
        <Button variant="secondary" disabled={busy} aria-pressed={row.id === selection} onClick={() => {
          if (dirty && !window.confirm("बदलाव save किए बिना इसे खोलना चाहते हैं?")) return;
          setSelection(row.id);
          setValue(editorValue(row.payload));
          setEditKey((n) => n + 1);
          setDirty(false);
          setPreview(undefined);
          window.scrollTo({ top: 0 });
        }}>Open</Button>
      </li>)}</ul>
      <Button variant="text" disabled={busy} onClick={() => {
        if (dirty && !window.confirm("बदलाव save किए बिना list refresh करना चाहते हैं?")) return;
        setBusy(true);
        void api.get<{ data: History }>(path, { stay: true }).then(({ data }) => {
          setHistory(data);
          setLoadedAt(Date.now());
          setSelection(data.revisions[0]?.id);
          setValue(editorValue(data.revisions[0]?.payload));
          setEditKey((n) => n + 1);
          setDirty(false);
          setWarning("");
          setPreview(undefined);
        }, showError).finally(() => setBusy(false));
      }}>Refresh list</Button>
    </details>}
  </div>;
}
