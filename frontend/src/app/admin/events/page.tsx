"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DataTable, ErrorState, LoadingState, NoAccess, PageHeader, Toolbar } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { controlClass, Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { eventKinds, eventStates, showEventDate, type List } from "@/lib/events";
import type { StaffListEvent } from "./types";

export default function EventsAdmin() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<List<StaffListEvent>>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    const params = new URLSearchParams(query);
    params.set("page", String(page));
    api.get<List<StaffListEvent>>(`/api/admin/events?${params}`, { signal: ctrl.signal })
      .then((data) => { if (!ctrl.signal.aborted) { setResult(data); setError(undefined); } })
      .catch((err) => { if (!ctrl.signal.aborted) setError(err); })
      .finally(() => { if (!ctrl.signal.aborted) setPending(false); });
    return () => ctrl.abort();
  }, [query, page, revision]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget)) if (String(value).trim()) params.set(key, String(value).trim());
    setPending(true);
    setQuery(params.toString());
    setPage(1);
    retry((n) => n + 1);
  }

  if (errorStatus(error) === 403 || errorStatus(error) === 404) return <NoAccess />;
  return (
    <>
      <PageHeader title="Events and contests">
        <Link href="/admin/events/new" className={buttonClass()}>Add event</Link>
      </PageHeader>
      <form onSubmit={submit}>
        <Toolbar className="items-end">
          <Field label="Name or location">{(p) => <Input {...p} type="search" name="q" maxLength={120} />}</Field>
          <Field label="Status">{(p) => <select {...p} className={controlClass} name="state">
            <option value="">All</option>{Object.entries(eventStates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>}</Field>
          <Field label="Type">{(p) => <select {...p} className={controlClass} name="kind">
            <option value="">All</option>{Object.entries(eventKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>}</Field>
          <Field label="Time">{(p) => <select {...p} className={controlClass} name="time">
            <option value="">All</option><option value="upcoming">Upcoming</option><option value="past">Past</option>
          </select>}</Field>
          <Field label="List">{(p) => <select {...p} className={controlClass} name="deleted">
            <option value="">Current</option><option value="true">Removed</option>
          </select>}</Field>
          <Button type="submit" variant="secondary" busy={pending}>Apply</Button>
        </Toolbar>
      </form>
      {pending ? <LoadingState /> : error ? <ErrorState message={errorMessage(error, "सूची नहीं खुल सकी।")} onRetry={() => {
        setPending(true); retry((n) => n + 1);
      }} /> : (
        <>
          <DataTable caption="Events" rows={result?.data ?? []} rowKey={(row) => row.id}
            empty={{ title: "No matching events" }}
            columns={[
              { label: "Name", plain: true, cell: (row) => <Link className="inline-flex min-h-11 items-center font-semibold underline" href={`/admin/events/${row.id}`}>{row.title}</Link> },
              { label: "Type", cell: (row) => eventKinds[row.kind] },
              { label: "Date", cell: (row) => showEventDate(row.startsAt, row.allDay) },
              { label: "Status", cell: (row) => eventStates[row.state] },
              { label: "Registrations", cell: (row) => row._count.entries },
            ]} />
          <div className="mt-4 flex gap-2">
            {page > 1 && <Button variant="secondary" onClick={() => { setPending(true); setPage(page - 1); }}>Previous page</Button>}
            {result && page * result.limit < result.total && <Button variant="secondary" onClick={() => { setPending(true); setPage(page + 1); }}>Next page</Button>}
          </div>
        </>
      )}
    </>
  );
}
