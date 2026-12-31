"use client";

import { useState } from "react";
import { DataTable, EmptyState, PageHeader, Toolbar } from "@/components/admin/page-parts";
import { adminApi, CsvDownload, dateText, numberText, Pager, Panel, State } from "@/components/admin/operations-ui";
import { fieldErrors, Line, useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";

const base = `${adminApi}/analytics`;
const metrics: Record<string, string> = {
  issue_open: "अंक खोले", download: "PDF डाउनलोड", page_read: "पन्ने पढ़े", story_read: "खबरें पढ़ीं", share_click: "साझा बटन पर क्लिक",
  empty_search: "बिना नतीजे की खोज", submission: "पाठक संदेश", returning_readership: "पाठक आए", correction: "प्रकाशित सुधार",
};
const subjects: Record<string, string> = { issue: "अंक", story: "खबर", issue_page: "अंक का पन्ना", kind: "संदेश का प्रकार",
  "issue:whatsapp": "अंक, व्हाट्सऐप पर", "story:whatsapp": "खबर, व्हाट्सऐप पर", "story:native": "खबर, फ़ोन से साझा",
  "story:copy": "खबर, लिंक कॉपी", term: "खोज का शब्द", device: "पहले भी आए" };
const kinds: Record<string, string> = { NEWS: "खबर", CORRECTION: "सुधार", EVENT: "कार्यक्रम", LISTING: "निर्देशिका", CONTACT: "संपर्क" };
type Row = { date: string; metric: string; subjectType: string; subjectId: string; count: number };
type Total = { metric: string; count: number };
type Report = { data: Row[]; totals: Total[]; from: string; to: string; page: number; next: boolean };

function Totals({ totals }: { totals: Total[] }) {
  const max = Math.max(1, ...totals.map(({ count }) => count));
  return <Panel title="Totals for These Dates">
    <ul className="space-y-3" aria-label="पाठक आँकड़ों का चार्ट">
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
    <PageHeader title="Reader Stats">
      {request.data && <CsvDownload key={query.toString()} href={`${base}/export.csv?${query}`} filename="azt-analytics.csv" />}
    </PageHeader>
    <form key={request.data?.from} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setRange({ from: String(form.get("from")), to: String(form.get("to")) });
      setPage(1);
    }}>
      <Toolbar className="items-end">
        <Line type="date" name="from" label="इस तारीख से" defaultValue={range.from || request.data?.from} error={errors.from} />
        <Line type="date" name="to" label="इस तारीख तक" defaultValue={range.to || request.data?.to} error={errors.to} />
        <Button type="submit">आँकड़े दिखाएँ</Button>
      </Toolbar>
    </form>
    <State request={request}>{(report) => !report.totals.length
      ? <EmptyState title="इन तारीखों में कोई आँकड़ा नहीं है" text="पाठक वेबसाइट पढ़ेंगे तो गिनती यहाँ दिखेगी।" /> : <div className="space-y-4">
      <Totals totals={report.totals} />
      <DataTable caption="रोज़ के पाठक आँकड़े" rows={report.data} rowKey={({ date, metric, subjectType, subjectId }) =>
        JSON.stringify([date, metric, subjectType, subjectId])} empty={{ title: "दिखाने के लिए कोई आँकड़ा नहीं है" }} columns={[
        { label: "तारीख", cell: (row) => dateText(row.date) },
        { label: "क्या हुआ", cell: (row) => metrics[row.metric] },
        { label: "किस पर", cell: (row) => `${subjects[row.subjectType] ?? ""}: ${row.subjectType === "device" ? row.subjectId === "yes" ? "हाँ" : "नहीं"
          : row.subjectType === "kind" ? kinds[row.subjectId] ?? "अन्य" : row.subjectId}` },
        { label: "कुल", cell: (row) => numberText(row.count) },
      ]} />
      <Pager previous={page > 1 ? () => setPage(page - 1) : undefined} next={report.next ? () => setPage(page + 1) : undefined} />
    </div>}</State>
  </>;
}
