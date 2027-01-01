"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DataTable, ErrorState, NoAccess, PageHeader, type Column } from "@/components/admin/page-parts";
import { InboxState, rowAssignee, staffName, type Assignee, type InboxRow } from "@/components/admin/inbox-shared";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";
import { kinds, states } from "@/lib/submissions";

type Result = { data: InboxRow[]; assignees: Assignee[]; total: number; page: number; limit: number };
const filters = { q: "", kind: "all", state: "all", assignee: "all" };
const all = { value: "all", label: "All" };
const options = (labels: Record<string, string>) => [all, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];

const columns: Column<InboxRow>[] = [
  { label: "Status", cell: (row) => <InboxState state={row.state} />, plain: true },
  { label: "Message", cell: (row) => <>
    <p className="font-semibold break-words">{row.title}</p>
    <p className="text-meta text-muted">{row.reference}</p>
  </>, plain: true },
  { label: "Type", cell: (row) => kinds[row.kind] },
  { label: "Assigned to", cell: rowAssignee },
  { label: "Time", cell: (row) => formatDateTime(row.createdAt, "short") },
  { label: "Action", cell: (row) => <Link href={`/admin/inbox/${row.id}`} aria-label={`Open ${row.reference}`}
    className="inline-flex min-h-11 items-center font-bold text-newspaper-red underline underline-offset-4">View</Link>, plain: true },
];

export default function InboxPage() {
  const [draft, setDraft] = useState(filters);
  const [query, setQuery] = useState({ ...filters, page: 1, attempt: 0 });
  const [result, setResult] = useState<Result>();
  const [failure, setFailure] = useState<unknown>();
  const [loading, setLoading] = useState(true);

  function load(next: typeof query) {
    setLoading(true);
    setFailure(undefined);
    setQuery(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(query.page) });
    for (const key of ["q", "kind", "state", "assignee"] as const) {
      if (query[key] && (key === "q" || query[key] !== "all")) params.set(key, query[key]);
    }
    api.get<Result>(`/api/admin/submissions?${params}`, { signal: controller.signal, stay: true }).then(
      (data) => { if (!controller.signal.aborted) { setResult(data); setLoading(false); } },
      (error) => { if (!controller.signal.aborted) { setFailure(error); setLoading(false); } },
    );
    return () => controller.abort();
  }, [query]);

  if (errorStatus(failure) === 403 || errorStatus(failure) === 401) return <NoAccess />;
  const assigneeOptions = [all, { label: "Assigned to me", value: "mine" }, { label: "Unassigned", value: "unassigned" },
    ...(result?.assignees ?? []).map((user) => ({ value: String(user.id), label: staffName(user) }))];

  return <>
    <PageHeader title="Reader messages" />
    <form className="mb-5 grid grid-cols-2 items-end gap-3 *:first:col-span-2 xl:*:first:col-span-1 xl:grid-cols-[2fr_1fr_1fr_1fr_auto]" onSubmit={(event) => {
      event.preventDefault();
      load({ ...draft, q: draft.q.trim(), page: 1, attempt: query.attempt + 1 });
    }}>
      <Field label="Search by headline or reference">{(p) => <Input {...p} type="search" maxLength={200} value={draft.q}
        onChange={(e) => setDraft({ ...draft, q: e.target.value })} />}</Field>
      <Field label="Type">{(p) => <Select {...p} value={draft.kind} options={options(kinds)}
        onValueChange={(kind) => setDraft({ ...draft, kind })} />}</Field>
      <Field label="Status">{(p) => <Select {...p} value={draft.state} options={options(states)}
        onValueChange={(state) => setDraft({ ...draft, state })} />}</Field>
      <Field label="Assigned to">{(p) => <Select {...p} value={draft.assignee} options={assigneeOptions}
        onValueChange={(assignee) => setDraft({ ...draft, assignee })} />}</Field>
      <Button type="submit" variant="secondary">Search</Button>
    </form>
    {failure ? <ErrorState message={errorMessage(failure, "संदेश लोड नहीं हो सके।")}
      onRetry={() => load({ ...query, attempt: query.attempt + 1 })} /> : <>
      <DataTable caption="Reader messages" rows={result?.data ?? []} columns={columns} rowKey={(row) => row.id}
        state={loading ? "loading" : "ready"} empty={{ title: "No matching messages" }} />
      {!loading && result && (result.total > result.limit || result.page > 1) && <nav className="mt-4 flex flex-wrap items-center gap-3" aria-label="Message pages">
        <Button variant="secondary" disabled={result.page === 1} onClick={() => load({ ...query, page: result.page - 1 })}>Previous page</Button>
        <span>Page {result.page}</span>
        <Button variant="secondary" disabled={result.page * result.limit >= result.total} onClick={() => load({ ...query, page: result.page + 1 })}>Next page</Button>
      </nav>}
    </>}
  </>;
}
