"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/fields";
import { EmptyState, ErrorState, LoadingState } from "./page-parts";
import type { Id, IssueStory } from "@/types/api";

export type SelectedStory = IssueStory & { title: string };
type Row = Omit<SelectedStory, "expectedVersion"> & {
  version: number; publication: string; allowedActions: string[];
};

export default function IssueStorySelection({ issueId, selected, onChange }: {
  issueId: Id; selected: SelectedStory[]; onChange: (stories: SelectedStory[]) => void;
}) {
  const [page, setPage] = useState(1);
  const [next, setNext] = useState(false);
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function load(page: number) {
    setLoading(true);
    setError("");
    setPage(page);
    try {
      const data = await api.get<{ data: Row[]; nextCursor: string | null }>(
        `/api/admin/articles?editionId=${issueId}&state=APPROVED&page=${page}`);
      setRows(data.data.filter(({ publication, allowedActions }) => publication !== "LIVE" && allowedActions.includes("approval.grant")));
      setNext(!!data.nextCursor);
    } catch (err) {
      setError(errorMessage(err, "मंज़ूर खबरें नहीं खुलीं।"));
    } finally {
      setLoading(false);
    }
  }

  return <details onToggle={(event) => { if (event.currentTarget.open && !rows && !loading) void load(1); }}>
    <summary className="flex min-h-11 cursor-pointer items-center">Choose stories to include with PDF</summary>
    <p role="status">{selected.length} खबरें चुनीं, ज़्यादा से ज़्यादा 25।</p>
    {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={() => void load(page)} /> :
      rows && (rows.length ? <ul>{rows.map((row) => {
        const checked = selected.some(({ id }) => id === row.id);
        return <li key={row.id}>
          <Checkbox checked={checked} disabled={selected.length >= 25 && !checked} label={row.title} onCheckedChange={(value) => {
            onChange(value === true ? [...selected, {
              id: row.id, title: row.title, revisionId: row.revisionId, expectedVersion: row.version,
            }] : selected.filter(({ id }) => id !== row.id));
          }} />
        </li>;
      })}</ul> : <EmptyState title="No approved stories on this page" />)}
    {!loading && !error && <div className="flex flex-wrap gap-2">
      {page > 1 && <Button variant="secondary" onClick={() => void load(page - 1)}>Previous page</Button>}
      {next && <Button variant="secondary" onClick={() => void load(page + 1)}>Next page</Button>}
    </div>}
  </details>;
}
