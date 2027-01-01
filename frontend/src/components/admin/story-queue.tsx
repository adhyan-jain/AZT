"use client";

import { FileUp, PenLine, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { roleOptions, staffOptions, type StoryOptions } from "@/components/admin/assignments";
import { DataTable, ErrorState, NoAccess, Notice, PageHeader, type Column } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Checkbox, controlClass, Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/issues";
import { stateChip } from "@/lib/state-chip";
import { allows } from "@/lib/workflow";
import type { Id, QueueRow, StaffOption, StoryAssignmentRole } from "@/types/api";

const states = [
  ["DRAFT", "Drafts"], ["IN_REVIEW", "In review"], ["CHANGES_REQUESTED", "Returned"],
  ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["SCHEDULED", "Scheduled"], ["RELEASED", "Published"],
] as const;
const dateFields = [
  ["createdFrom", "Created from"], ["createdTo", "Created to"],
  ["updatedFrom", "Updated from"], ["updatedTo", "Updated to"],
] as const;
const tagFields = [["categoryId", "Category", "categories", "categoryIds"],
  ["communityId", "Community", "communities", "communityIds"], ["regionId", "Region", "regions", "regionIds"]] as const;
type Options = Record<(typeof tagFields)[number][2], { id: Id; name: string }[]>;
type Page = { data: QueueRow[]; staff: StaffOption[]; counts: Record<string, number>; page: number; limit: number; total: number };
type Saved = { id: Id; name: string; query: Record<string, string | number> };
type Result = { id: number; ok: boolean; error?: { messageHi: string } };

const emptyOptions = { categories: [], communities: [], regions: [] };
const optionsFor = (list: { id: Id; name: string }[]) => list.map(({ id, name }) => ({ value: String(id), label: name }));
const isoDate = (v: string) => new Date(`${v}T00:00:00+05:30`);
const dayInIndia = (ms: number) => new Date(ms + 19_800_000).toISOString().slice(0, 10);
const dateInput = (value: string | null, end: boolean) => {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? dayInIndia(ms - (end ? 86_400_000 : 0)) : "";
};

function DeskSelect({ label, name, value, options, all = "All", required }: {
  label: string; name: string; value?: string | null; options: readonly { value: string; label: string }[]; all?: string; required?: boolean;
}) {
  return <Field label={label}>{(p) => <select {...p} name={name} defaultValue={value ?? ""} className={controlClass} required={required}>
    <option value="">{all}</option>
    {value && !options.some((o) => o.value === value) && <option value={value}>{value}</option>}
    {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>}</Field>;
}

export default function StoryQueue({ bin = false }: { bin?: boolean }) {
  return <Suspense fallback={<p role="status">खबरें लोड हो रही हैं…</p>}><QueueUrl bin={bin} /></Suspense>;
}

function QueueUrl({ bin }: { bin: boolean }) {
  const params = useSearchParams().toString();
  return <Queue key={params} params={params} bin={bin} />;
}

function Queue({ params, bin }: { params: string; bin: boolean }) {
  const router = useRouter();
  const { user, access } = useAuth();
  const can = (action: string) => user?.role === "ADMIN" || access.permissions.includes(action);
  const base = bin ? "/admin/articles/bin" : "/admin/articles";
  const query = new URLSearchParams(params);
  const [page, setPage] = useState<Page | null>(null);
  const [options, setOptions] = useState<Options>(emptyOptions);
  const [editions, setEditions] = useState<{ id: Id; title: string }[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [name, setName] = useState("");
  const [pickedFilter, setPickedFilter] = useState("");
  const [selection, setSelection] = useState<Id[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [controlsError, setControlsError] = useState("");
  const [listControlsError, setListControlsError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);

  function open(next: URLSearchParams) {
    const search = next.toString();
    router.push(search ? `${base}?${search}` : base);
  }
  const load = useCallback((signal?: AbortSignal) => {
    const next = new URLSearchParams(params);
    if (bin) next.set("bin", "true");
    else next.delete("bin");
    return api.get<Page>(`/api/admin/articles?${next}`, { signal }).then((data) => {
      if (signal?.aborted) return;
      setPage(data);
      setError("");
      setForbidden(false);
    }, (err: unknown) => {
      if (signal?.aborted) return;
      setForbidden(errorStatus(err) === 403);
      setError(errorMessage(err, "खबरों की सूची नहीं मिली।"));
    }).finally(() => {
      if (!signal?.aborted) setLoading(false);
    });
  }, [bin, params]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    if (!bin) {
      void Promise.all(tagFields.map(([, , kind]) => api.get<{ data: Options[typeof kind] }>(`/api/${kind}`, { signal: controller.signal })))
        .then(([categories, communities, regions]) => setOptions({ categories: categories.data, communities: communities.data, regions: regions.data }))
        .catch(() => { if (!controller.signal.aborted) setListControlsError("कुछ छँटाई विकल्प नहीं मिले।"); });
      void api.get<{ data: { id: Id; title: string }[] }>("/api/admin/articles/edition-options", { signal: controller.signal })
        .then((r) => setEditions(r.data)).catch(() => { if (!controller.signal.aborted) setListControlsError("अंकों की सूची नहीं मिली।"); });
      void api.get<{ data: Saved[] }>("/api/admin/articles/saved-filters", { signal: controller.signal })
        .then((r) => setSaved(r.data)).catch(() => { if (!controller.signal.aborted) setControlsError("सहेजी हुई छँटाई नहीं मिली।"); });
    }
    return () => controller.abort();
  }, [bin, load]);

  const selected = (page?.data ?? []).filter((a) => selection.includes(a.id));
  const hasBulk = !bin && page?.data.some((a) => ["draft.submit", "approval.request", "article.assign", "article.classify"].some((p) => allows(a.allowedActions, p)));
  const columns: Column<QueueRow>[] = [
    ...(hasBulk ? [{
      label: "Select", plain: true, inline: true, className: "order-last ml-auto", cell: (a: QueueRow) => <Checkbox label={<span className="sr-only">{a.title || "Untitled story"}</span>}
        checked={selection.includes(a.id)} disabled={busy}
        onCheckedChange={(on) => setSelection((old) => on ? [...old, a.id] : old.filter((id) => id !== a.id))} />,
    }] : []),
    { label: "Status", plain: true, inline: true, cell: (a) => {
      const [status, label] = a.publication === "WITHDRAWN" ? (["withdrawn", undefined] as const) : stateChip(a.state);
      return <StatusChip status={status}>{label}</StatusChip>;
    } },
    { label: "Story", plain: true, className: "order-first lg:w-full", cell: (a) => <Link href={`/admin/articles/${a.id}`} className="inline-flex min-h-11 items-center font-heading text-headline-list hover:text-newspaper-red">{a.title || "Untitled story"}</Link> },
    { label: "Assigned to", plain: true, inline: true, className: "text-meta lg:whitespace-nowrap", cell: (a) => <div>
      {a.assignments.map((work) => <p key={work.id}>{work.user.name || `Staff member ${work.userId}`}</p>)}
      {!a.assignments.length && <p>Not set</p>}
      {a.needsOwner && <p className="text-newspaper-red">नया assignee चुनें।</p>}
    </div> },
    { label: bin ? "Moved to trash" : "Changes", plain: true, inline: true, className: "whitespace-nowrap text-meta", cell: (a) =>
      formatDateTime(a.deletedAt || a.updatedAt) },
  ];

  async function save(remove: boolean) {
    setBusy(true);
    setControlsError("");
    try {
      if (remove) {
        await api.delete(`/api/admin/articles/saved-filters/${pickedFilter}`);
        setPickedFilter("");
      } else {
        const filters = Object.fromEntries([...query].filter(([key]) => !["page", "cursor", "bin"].includes(key)));
        await api.post("/api/admin/articles/saved-filters", { name, query: filters });
        setName("");
      }
      setSaved((await api.get<{ data: Saved[] }>("/api/admin/articles/saved-filters")).data);
      setNotice(remove ? "सहेजी हुई छँटाई हट गई।" : "छँटाई सहेज दी गई।");
    } catch (err) {
      setControlsError(errorMessage(err, "छँटाई सहेजी नहीं जा सकी।"));
    } finally { setBusy(false); }
  }

  async function bulk(action: object) {
    setBusy(true);
    setResults([]);
    try {
      const { data } = await api.post<{ data: Result[] }>("/api/articles/bulk", {
        action, items: selected.map(({ id, version }) => ({ id, expectedVersion: version })),
      });
      setResults(data);
      setSelection([]);
      await load();
    } catch (err) {
      setControlsError(errorMessage(err, "चुनी खबरों पर काम पूरा नहीं हुआ।"));
    } finally { setBusy(false); }
  }

  if (forbidden) return <NoAccess />;
  const extraFilters = [...query.keys()].filter((key) => !["q", "state", "page", "cursor", "bin"].includes(key)).length;
  const stateLink = (state: string) => {
    const next = new URLSearchParams(query);
    next.delete("page");
    if (state) next.set("state", state);
    else next.delete("state");
    return next.size ? `${base}?${next}` : base;
  };
  const tabs = !bin && <nav aria-label="Story status" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
    {[["", "All"] as const, ...states].map(([value, label]) => {
      const active = (query.get("state") ?? "") === value;
      return <Link key={value} href={stateLink(value)} aria-current={active ? "page" : undefined}
        className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-4 px-3 font-bold ${active ? "border-newspaper-red text-newspaper-red" : "border-transparent hover:border-border"}`}>
        {label}{!!page?.counts[value] && <span className="text-meta font-normal">{page.counts[value]}</span>}
      </Link>;
    })}
  </nav>;
  const form = !bin && <form className="mb-4" onSubmit={(e) => {
    e.preventDefault();
    const values = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget)) {
      if (typeof value !== "string" || !value.trim()) continue;
      if (dateFields.some(([field]) => field === key)) {
        const date = isoDate(value);
        if (key.endsWith("To")) date.setUTCDate(date.getUTCDate() + 1);
        values.set(key, date.toISOString());
      } else values.set(key, value.trim());
    }
    open(values);
  }}>
    {query.get("state") && <input type="hidden" name="state" value={query.get("state")!} />}
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1"><Field label="Search stories">{(p) => <Input {...p} name="q" type="search" maxLength={200} placeholder="Headline, author or text" defaultValue={query.get("q") ?? ""} />}</Field></div>
      <Button type="submit">Search</Button>
    </div>
    <details className="mt-3" open={extraFilters > 0}>
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-bold"><SlidersHorizontal aria-hidden className="size-4" />More filters{extraFilters > 0 && ` (${extraFilters})`}</summary>
      <div className="mt-2 grid gap-3 border border-border p-4 sm:grid-cols-2 lg:grid-cols-4">
        <DeskSelect name="assignee" label="Assigned to" value={query.get("assignee")} options={staffOptions(page?.staff ?? [])} />
        <DeskSelect name="editionId" label="Issue" value={query.get("editionId")} options={optionsFor(editions.map((e) => ({ id: e.id, name: e.title })))} />
        {tagFields.map(([key, label, kind]) => <DeskSelect key={key} name={key} label={label} value={query.get(key)} options={optionsFor(options[kind])} />)}
        <DeskSelect name="sort" label="Sort by" value={query.get("sort")} all="Latest changes"
          options={[{ value: "created", label: "Newest stories first" }, { value: "oldest", label: "Oldest stories first" }, { value: "title", label: "Headline" }]} />
        {dateFields.map(([key, label]) => <Field key={key} label={label}>
          {(p) => <Input {...p} name={key} type="date" defaultValue={dateInput(query.get(key), key.endsWith("To"))} />}
        </Field>)}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" name="mine" value="true" defaultChecked={query.get("mine") === "true"} className="size-5" /> My stories only</label>
          <Button type="submit" variant="secondary">Apply filters</Button>
          <Link href={base} className="inline-flex min-h-11 items-center underline underline-offset-4">Clear filters</Link>
        </div>
      </div>
    </details>
  </form>;

  return <>
    <PageHeader title={bin ? "Story trash" : "All stories"}>
      {bin ? <Link href="/admin/articles" className={buttonClass("secondary")}>Back to stories</Link> :
        (can("draft.edit") || can("article.purge")) && <Link href="/admin/articles/bin" className={buttonClass("link")}>Trash</Link>}
      {!bin && can("draft.create") && <Link href="/admin/articles/new" className={buttonClass("primary")}><PenLine aria-hidden />Add story</Link>}
      {!bin && can("edition.manage") && <Link href="/admin/editions/new" className={buttonClass("dark")}><FileUp aria-hidden />Upload issue</Link>}
    </PageHeader>
    {tabs}
    {form}
    {listControlsError && <Notice tone="warning">{listControlsError}</Notice>}
    {!bin && (saved.length > 0 || extraFilters > 0 || query.get("q")) && <details className="mb-4 border border-border p-3">
      <summary className="flex min-h-11 cursor-pointer items-center font-bold">Saved filters</summary>
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Field label="Filter name">{(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field>
        <div><Button variant="secondary" busy={busy} disabled={!name.trim()} onClick={() => void save(false)}>Save current filters</Button></div>
        {saved.length > 0 && <>
          <Field label="Saved filter">{(p) => <select {...p} className={controlClass} value={pickedFilter} onChange={(e) => setPickedFilter(e.target.value)}>
            <option value="">Select</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>}</Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!pickedFilter || busy} onClick={() => {
              const filter = saved.find((s) => String(s.id) === pickedFilter);
              if (filter) open(new URLSearchParams(Object.entries(filter.query).map(([key, value]) => [key, String(value)])));
            }}>Apply</Button>
            <Button variant="secondary" disabled={!pickedFilter || busy} onClick={() => void save(true)}>Remove</Button>
          </div>
        </>}
        {!saved.length && <p>अभी कोई छँटाई सहेजी नहीं गई है।</p>}
      </div>
    </details>}
    {controlsError && <Notice tone="error">{controlsError}</Notice>}
    {notice && <p role="status">{notice}</p>}
    {selected.length > 0 && <BulkControls key={selected.map((a) => a.id).join(",")} rows={selected} options={options} busy={busy} run={bulk} />}
    {results.length > 0 && <div className="my-3"><Notice tone={results.every((r) => r.ok) ? "success" : "warning"}>
      <ul>{results.map((result) => <li key={result.id}>{page?.data.find((row) => Number(row.id) === result.id)?.title || `Story ${result.id}`}: {result.ok ? "बदलाव save हो गया है।" : result.error?.messageHi}</li>)}</ul>
    </Notice></div>}
    {error ? <ErrorState message={error} onRetry={() => void load()} /> : <>
      {page && <p className="mb-2 text-meta">{page.total} Stories</p>}
      <DataTable caption="Stories" columns={columns} rows={page?.data ?? []} rowKey={(a) => a.id}
        state={loading ? "loading" : "ready"} empty={{ title: "No stories found" }} />
      {page && <nav aria-label="Story pages" className="mt-4 flex flex-wrap gap-2">
        {page.page > 1 && <Button variant="secondary" onClick={() => { query.set("page", String(page.page - 1)); open(query); }}>Previous page</Button>}
        {page.page * page.limit < page.total && <Button variant="secondary" onClick={() => { query.set("page", String(page.page + 1)); open(query); }}>Next page</Button>}
      </nav>}
    </>}
  </>;
}

function BulkControls({ rows, options, busy, run }: { rows: QueueRow[]; options: Options; busy: boolean; run: (action: object) => Promise<void> }) {
  const [kind, setKind] = useState("");
  const [role, setRole] = useState<StoryAssignmentRole>("AUTHOR");
  const [staff, setStaff] = useState<StoryOptions | null>(null);
  const [error, setError] = useState("");
  const allowed = (p: string) => rows.some((r) => allows(r.allowedActions, p));
  const available = [
    ...(allowed("article.assign") ? [{ value: "assign", label: "Assign" }] : []),
    ...(allowed("article.classify") ? [{ value: "tag", label: "Add category, community or region" }] : []),
    ...(allowed("draft.submit") || allowed("approval.request") ? [{ value: "submit", label: "Send for review" }] : []),
  ];
  async function load() {
    setError("");
    try {
      const ids = rows.filter((r) => allows(r.allowedActions, "article.assign")).map((r) => r.id).join(",");
      setStaff((await api.get<{ data: StoryOptions }>(`/api/admin/articles/assignment-options?ids=${ids}`)).data);
    } catch (err) { setError(errorMessage(err, "कर्मचारियों की सूची नहीं मिली।")); }
  }

  return <form className="my-4 grid gap-3 border border-border p-3 sm:grid-cols-2" onSubmit={(e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (kind === "assign" && form.get("userId")) void run({ kind, role, userId: Number(form.get("userId")) });
    if (kind === "tag") {
      const tags = Object.fromEntries(tagFields.flatMap(([, , , field]) => form.get(field) ? [[field, [Number(form.get(field))]]] : []));
      if (Object.keys(tags).length) void run({ kind, ...tags });
      else setError("कोई विषय, समाज या इलाका चुनें।");
    }
    if (kind === "submit") void run({ kind });
  }}>
    <Field label={`Action for ${rows.length} selected stories`}>{(p) => <select {...p} className={controlClass} value={kind} onChange={(e) => {
      setKind(e.target.value);
      setError("");
      if (e.target.value === "assign" && !staff) void load();
    }}><option value="">Select</option>{available.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>}</Field>
    {kind === "assign" && <>
      <Field label="Role">{(p) => <select {...p} className={controlClass} value={role} onChange={(e) => setRole(e.target.value as StoryAssignmentRole)}>
        {roleOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
      </select>}</Field>
      {staff ? <DeskSelect key={role} name="userId" label="Staff member" options={staffOptions(staff[role])} all="Select" required /> :
        error ? <Button variant="secondary" onClick={() => void load()}>Try again</Button> : <p role="status">कर्मचारी लोड हो रहे हैं…</p>}
      {staff && !staff[role].length && <p>इन खबरों के लिए कोई सक्रिय कर्मचारी उपलब्ध नहीं है।</p>}
    </>}
    {kind === "tag" && tagFields.map(([, label, taxonomy, field]) => <DeskSelect key={field} name={field} label={label} options={optionsFor(options[taxonomy])} all="Select" />)}
    {error && <Notice tone="error">{error}</Notice>}
    {!!kind && <div><Button type="submit" busy={busy} disabled={kind === "assign" && !staff?.[role].length}>Apply</Button></div>}
  </form>;
}
