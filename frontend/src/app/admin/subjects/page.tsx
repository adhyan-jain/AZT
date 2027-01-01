"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Affiliations, { type Affiliation, type DraftAffiliation } from "@/components/admin/affiliations";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { controlClass, Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { subjectKinds, type SubjectKind, type SubjectOption } from "@/lib/subjects";

const endpoint = "/api/admin/subjects";
const placeKinds = { DELHI_ZONE: "Delhi zone", LOCALITY: "Neighbourhood", NCR_TOWN: "NCR town" };
type Subject = SubjectOption & {
  nameEn: string; descriptionEn: string; affiliations: Affiliation[]; _count: { articles: number };
  description: string; aliases: string[]; parentId: number | null; order: number; hidden: boolean;
  placeKind: keyof typeof placeKinds | null; version: number; mergedInto: SubjectOption | null; merges: { id: number }[];
};
type Impact = { source: Subject; target: Subject; stories: number; shared: number; drafts: number; affiliations: number; children: number; previousMerges: number };

function SubjectForm({ item, kind, close, saved }: { item: Subject | null; kind: SubjectKind; close: () => void; saved: () => void }) {
  const [parents, setParents] = useState<SubjectOption[]>([]);
  const [affiliations, setAffiliations] = useState<DraftAffiliation[]>(() => (item?.affiliations ?? []).map((row, i) => ({
    ...row, key: i + 1, startsOn: row.startsOn.slice(0, 10), endsOn: row.endsOn?.slice(0, 10) ?? null,
  })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const canHaveParent = kind === "PERSON" || kind === "PLACE";

  useEffect(() => {
    if (!canHaveParent) return;
    const controller = new AbortController();
    api.get<{ data: SubjectOption[] }>(`${endpoint}/options?kind=${kind}`, { signal: controller.signal }).then(
      ({ data }) => setParents(data),
      (err) => { if (!controller.signal.aborted) setError(errorMessage(err, "ऊपर के नाम नहीं खुले।")); },
    );
    return () => controller.abort();
  }, [kind, canHaveParent]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const slug = text("slug").normalize("NFC").toLowerCase();
    if (!/^[\p{L}\p{M}\p{N}_]+(?:-[\p{L}\p{M}\p{N}_]+)*$/u.test(slug)) {
      setFieldError("लिंक में अक्षर, अंक या डैश रखें।");
      return;
    }
    setFieldError("");
    setError("");
    setBusy(true);
    const body = {
      kind, slug, name: text("name"), description: text("description"), aliases: text("aliases").split(/[,\n]/).map((value) => value.trim()).filter(Boolean),
      placeKind: text("placeKind") || null, parentId: Number(text("parentId")) || null,
      nameEn: text("nameEn"), descriptionEn: text("descriptionEn"),
      ...(kind === "PERSON" ? { affiliations: affiliations.map(({ organisationId, role, startsOn, endsOn, evidence }) => ({
        organisationId, role, startsOn, endsOn, evidence,
      })) } : {}),
      hidden: data.has("hidden"), order: Number(text("order")), expectedVersion: item?.version ?? 0,
    };
    try {
      if (item) await api.put(`${endpoint}/${item.id}`, body);
      else await api.post(endpoint, body);
      saved();
    } catch (err) {
      const message = errorMessage(err, "नाम सहेजा नहीं गया।");
      if (errorStatus(err) === 409 && !item) setFieldError(message);
      else setError(message);
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="mb-6 grid max-w-2xl gap-3 border border-border bg-paper p-4">
    <h2 className="font-heading text-headline-list">{item ? "Edit name" : `Add name (${subjectKinds[kind].label})`}</h2>
    {error && <Notice tone="error">{error}</Notice>}
    <Field label="Name">{(p) => <Input {...p} name="name" autoFocus required maxLength={150} defaultValue={item?.name} />}</Field>
    <Field label="Web address name" error={fieldError}>{(p) => <Input {...p} name="slug" required maxLength={150} defaultValue={item?.slug} />}</Field>
    <Field label="Other names and Roman spellings" help="हर नाम अलग लाइन में लिखें।">{(p) => <Textarea {...p} name="aliases" rows={3} defaultValue={item?.aliases.join("\n")} />}</Field>
    <Field label="Website introduction">{(p) => <Textarea {...p} name="description" rows={4} maxLength={4000} defaultValue={item?.description} />}</Field>
    <details><summary className="flex min-h-11 cursor-pointer items-center font-semibold">English version</summary>
      <div className="grid gap-3">
        <Field label="English name">{(p) => <Input {...p} name="nameEn" maxLength={150} defaultValue={item?.nameEn} />}</Field>
        <Field label="English introduction">{(p) => <Textarea {...p} name="descriptionEn" rows={3} maxLength={4000} defaultValue={item?.descriptionEn} />}</Field>
      </div>
    </details>
    {kind === "PERSON" && <Affiliations value={affiliations} change={setAffiliations} />}
    {kind === "PLACE" && <Field label="Place type">{(p) => <select {...p} name="placeKind" className={controlClass} defaultValue={item?.placeKind ?? ""} required>
      <option value="">Select</option>{Object.entries(placeKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>}</Field>}
    {canHaveParent && <Field label="Parent place">{(p) => <select {...p} name="parentId" className={controlClass} defaultValue={item?.parentId ?? ""}>
      <option value="">None</option>
      {item?.parentId && !parents.some((row) => row.id === item.parentId) && <option value={item.parentId}>Current parent</option>}
      {parents.filter((parent) => parent.id !== item?.id).map((parent) => <option key={parent.id} value={parent.id}>{parent.name}</option>)}
    </select>}</Field>}
    <Field label="List order">{(p) => <Input {...p} type="number" name="order" defaultValue={item?.order ?? 0} min={0} max={10000} />}</Field>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="hidden" defaultChecked={item?.hidden} /> Hide from website</label>
    <div className="flex flex-wrap gap-2"><Button type="submit" busy={busy}>Save</Button><Button variant="secondary" disabled={busy} onClick={close}>Close</Button></div>
  </form>;
}

function MergeForm({ source, close, confirm }: { source: Subject; close: () => void; confirm: (impact: Impact) => void }) {
  const [options, setOptions] = useState<SubjectOption[]>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get<{ data: SubjectOption[] }>(`${endpoint}/options?${new URLSearchParams({ kind: source.kind, q: query })}`, { signal: controller.signal }).then(
        ({ data }) => setOptions(data.filter((row) => row.id !== source.id)),
        (err) => { if (!controller.signal.aborted) setError(errorMessage(err, "नाम नहीं मिले।")); },
      );
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [source, query]);

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const id = Number(new FormData(event.currentTarget).get("target"));
    if (!id) return;
    setError("");
    setBusy(true);
    try {
      const { data } = await api.get<{ data: Impact }>(`${endpoint}/${source.id}/merge/${id}`);
      confirm(data);
    } catch (err) {
      setError(errorMessage(err, "मिलान की जानकारी नहीं मिली।"));
    } finally { setBusy(false); }
  }

  return <form onSubmit={preview} className="mb-6 grid max-w-xl gap-3 border border-border bg-paper p-4">
    <h2 className="font-heading text-headline-list">{source.name}  — Merge into another name</h2>
    {error && <Notice tone="error">{error}</Notice>}
    <Field label="Search names">{(p) => <Input {...p} type="search" autoFocus maxLength={150} value={query} onChange={(event) => setQuery(event.target.value)} />}</Field>
    {!options ? <LoadingState rows={1} /> : options.length ? <Field label="Name to keep">{(p) => <select {...p} name="target" required className={controlClass}>
      <option value="">Select</option>{options.map((option) => <option key={option.id} value={option.id}>{option.name} ({option.slug})</option>)}
    </select>}</Field> : <p>कोई दूसरा नाम नहीं मिला।</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" busy={busy} disabled={!options?.length}>Preview changes</Button>
      <Button variant="secondary" onClick={close}>Close</Button>
    </div>
  </form>;
}

export default function AdminSubjects() {
  const [kind, setKind] = useState<SubjectKind>("PERSON");
  const [query, setQuery] = useState({ q: "", page: 1 });
  const [response, setResponse] = useState<{ data: Subject[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [editing, setEditing] = useState<Subject | null>();
  const [joining, setJoining] = useState<Subject>();
  const [impact, setImpact] = useState<Impact>();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setResponse(await api.get(`${endpoint}?${new URLSearchParams({ kind, q: query.q, page: String(query.page) })}`));
      setError("");
      setForbidden(false);
    } catch (err) {
      setForbidden(errorStatus(err) === 403);
      setError(errorMessage(err, "नामों की सूची नहीं खुली।"));
    }
  }, [kind, query]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function change(path: string, payload: unknown, message: string) {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`${endpoint}${path}`, payload);
      toast({ message });
      setImpact(undefined);
      setJoining(undefined);
      await load();
    } catch (err) { toast({ message: errorMessage(err, "बदलाव नहीं हुआ।") }); }
    finally { setBusy(false); }
  }

  if (forbidden) return <NoAccess />;
  return <>
    <PageHeader title="Story subjects">
      <a className={buttonClass("secondary")} href={`${endpoint}/export?${new URLSearchParams({ kind, q: query.q })}`} download>Download list</a>
      <Button onClick={() => { setJoining(undefined); setImpact(undefined); setEditing(null); }}>Add name</Button></PageHeader>
    <nav aria-label="Subject type" className="my-4 flex flex-wrap gap-2">
      {(Object.keys(subjectKinds) as SubjectKind[]).map((key) => <Button variant={key === kind ? "primary" : "secondary"} aria-pressed={key === kind} key={key}
        onClick={() => { setKind(key); setQuery({ q: "", page: 1 }); setEditing(undefined); setJoining(undefined); setImpact(undefined); }}>{subjectKinds[key].label}</Button>)}
    </nav>
    {editing !== undefined && <SubjectForm key={editing?.id ?? kind} item={editing} kind={kind} close={() => setEditing(undefined)}
      saved={() => { setEditing(undefined); toast({ message: "नाम सहेजा गया।" }); void load(); }} />}
    {joining && <MergeForm key={joining.id} source={joining} close={() => { setJoining(undefined); setImpact(undefined); }} confirm={setImpact} />}
    {impact && <section className="mb-4 grid max-w-xl gap-3 border border-border p-4">
      <h2 className="font-heading text-headline-list">{impact.source.name}  into  {impact.target.name} </h2>
      <ul className="list-disc pl-5">
        <li>Linked stories {impact.stories}</li><li>Stories with both names {impact.shared}</li>
        <li>Drafts {impact.drafts}</li><li>Organisation records {impact.affiliations}</li>
      </ul>
      {impact.children || impact.previousMerges ? <Notice tone="warning">पहले नीचे जुड़े नाम या पिछला मिलान ठीक करें।</Notice> : <>
        <p>पुराना लिंक नए नाम पर खुलेगा। यह बदलाव वापस ले सकते हैं।</p>
        <Button className="justify-self-start" busy={busy} onClick={() => void change(`/${impact.source.id}/merge`, {
          targetId: impact.target.id, expectedVersion: impact.source.version, targetVersion: impact.target.version,
        }, "नाम मिला दिए गए।")}>Merge names</Button>
      </>}
    </section>}
    <form className="my-4 flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      setQuery({ q: String(new FormData(event.currentTarget).get("q") ?? ""), page: 1 });
    }}>
      <Field label="Search names">{(p) => <Input {...p} key={kind} name="q" type="search" maxLength={150} />}</Field>
      <Button type="submit">Search</Button>
    </form>
    {error ? <ErrorState message={error} onRetry={load} /> : !response ? <LoadingState /> : !response.data.length ? <EmptyState title="No matching names" /> :
      <ul className="divide-y divide-border border-y border-border">
        {response.data.map((item) => <li key={item.id} className="space-y-1 py-3">
          <h2 className="font-heading text-headline-list">{item.name}</h2>
          <p className="flex flex-wrap gap-x-4 text-muted"><span>{item._count.articles} Stories</span>
            {item.placeKind && <span>{placeKinds[item.placeKind]}</span>}{item.hidden && <strong>Hidden from website</strong>}<span>{item.slug}</span></p>
          {item.mergedInto ? <>
            <p>{item.mergedInto.name} में मिला हुआ है।</p>
            {!!item.affiliations.length && <details>
              <summary className="flex min-h-11 cursor-pointer items-center">Roles in the organisation</summary>
              <ul className="space-y-2">{item.affiliations.map((row) => <li key={`${row.organisationId}-${row.role}-${row.startsOn}`}>
                {row.organisation?.name}, {row.role}, {row.startsOn.slice(0, 10)}{row.endsOn ? ` – ${row.endsOn.slice(0, 10)}` : ""}
                <p className="whitespace-pre-wrap">{row.evidence}</p>
              </li>)}</ul>
            </details>}
            {item.merges[0] && <Button variant="secondary" disabled={busy} onClick={() => setAsk({
              title: "Undo merge", text: `${item.name} फिर अलग नाम हो जाएगा।`, confirm: "Undo merge",
              run: () => void change(`/merges/${item.merges[0].id}/undo`, { expectedVersion: item.version }, "मिलान वापस लिया गया।"),
            })}>Undo merge</Button>}
          </> : <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { setEditing(item); setJoining(undefined); setImpact(undefined); }}>Edit</Button>
            {!item.hidden && <Button variant="text" onClick={() => { setJoining(item); setImpact(undefined); setEditing(undefined); }}>Merge into another name</Button>}
          </div>}
        </li>)}
      </ul>}
    <div className="mt-4 flex gap-2">
      {query.page > 1 && <Button variant="secondary" onClick={() => setQuery({ ...query, page: query.page - 1 })}>Previous page</Button>}
      {response?.hasMore && <Button variant="secondary" onClick={() => setQuery({ ...query, page: query.page + 1 })}>More names</Button>}
    </div>
    <ActionDialog ask={ask} onClose={() => setAsk(null)} />
  </>;
}
