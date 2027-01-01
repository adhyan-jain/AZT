"use client";

import { useState } from "react";
import { DataTable, EmptyState, PageHeader, Toolbar } from "@/components/admin/page-parts";
import { adminApi, CsvDownload, dateText, numberText, Pager, Panel, State } from "@/components/admin/operations-ui";
import { fieldErrors, Line, useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";

const base = `${adminApi}/analytics`;
const metrics: Record<string, string> = {
  issue_open: "Issue opens", download: "PDF downloads", page_read: "Page reads", story_read: "Story reads", share_click: "Share clicks",
  empty_search: "Searches with no results", submission: "Reader messages", returning_readership: "Returning readers", correction: "Published corrections",
};
const subjects: Record<string, string> = { issue: "Issue", story: "Story", issue_page: "Issue page", kind: "Message type",
  "issue:whatsapp": "Issue shared on WhatsApp", "story:whatsapp": "Story shared on WhatsApp", "story:native": "Story shared from phone",
  "story:copy": "Story link copied", term: "Search term", device: "Returning reader" };
const kinds: Record<string, string> = { NEWS: "Story", CORRECTION: "Correction", EVENT: "Event", LISTING: "Directory", CONTACT: "Contact" };
type Row = { date: string; metric: string; subjectType: string; subjectId: string; count: number };
type Total = { metric: string; count: number };
type Report = { data: Row[]; totals: Total[]; from: string; to: string; page: number; next: boolean };

function Totals({ totals }: { totals: Total[] }) {
  const max = Math.max(1, ...totals.map(({ count }) => count));
  return <Panel title="Totals for these dates">
    <ul className="space-y-3" aria-label="Reader statistics chart">
      {totals.map(({ metric, count }) => <li key={metric} className="space-y-1">
        <p className="flex flex-wrap justify-between gap-2"><span>{metrics[metric]}</span><span className="font-bold tabular-nums">{numberText(count)}</span></p>
        <div aria-hidden="true" className="h-3 bg-cream-dark">
          <div className="h-full bg-newspaper-red" style={{ width: `${count * 100 / max}%` }} />
        </div>
      </li>)}
    </ul>
  </Panel>;
}

export default function AnalyticsPage() {
  const [range, setRange] = useState({ from: "", to: "" });
  const [page, setPage] = useState(1);
  const query = new URLSearchParams(Object.entries(range).filter(([, value]) => value));
  const request = useDesk<Report>(`${base}?${query}&page=${page}`, true);
  const errors = fieldErrors(request.error);
  return <>
    <PageHeader title="Reader statistics">
      {request.data && <CsvDownload key={query.toString()} href={`${base}/export.csv?${query}`} filename="azt-analytics.csv" />}
    </PageHeader>
    <form key={request.data?.from} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setRange({ from: String(form.get("from")), to: String(form.get("to")) });
      setPage(1);
    }}>
      <Toolbar className="items-end">
        <Line type="date" name="from" label="From date" defaultValue={range.from || request.data?.from} error={errors.from} />
        <Line type="date" name="to" label="To date" defaultValue={range.to || request.data?.to} error={errors.to} />
        <Button type="submit">Show statistics</Button>
      </Toolbar>
    </form>
    <State request={request}>{(report) => !report.totals.length
      ? <EmptyState title="No statistics for these dates" text="पाठक वेबसाइट पढ़ेंगे तो गिनती यहाँ दिखेगी।" /> : <div className="space-y-4">
      <Totals totals={report.totals} />
      <DataTable caption="Daily reader statistics" rows={report.data} rowKey={({ date, metric, subjectType, subjectId }) =>
        JSON.stringify([date, metric, subjectType, subjectId])} empty={{ title: "No statistics for these dates" }} columns={[
        { label: "Date", cell: (row) => dateText(row.date) },
        { label: "Activity", cell: (row) => metrics[row.metric] },
        { label: "Item", cell: (row) => `${subjects[row.subjectType] ?? ""}: ${row.subjectType === "device" ? row.subjectId === "yes" ? "Yes" : "No"
          : row.subjectType === "kind" ? kinds[row.subjectId] ?? "Other" : row.subjectId}` },
        { label: "Total", cell: (row) => numberText(row.count) },
      ]} />
      <Pager previous={page > 1 ? () => setPage(page - 1) : undefined} next={report.next ? () => setPage(page + 1) : undefined} />
    </div>}</State>
  </>;
}
