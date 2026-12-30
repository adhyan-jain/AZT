"use client";

import { FileUp, PenLine } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip, StatusChip } from "@/components/ui/chip";
import { Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { stateChip } from "@/lib/state-chip";
import type { QueueRow } from "@/types/api";

const filters = [
  { key: "", label: "सभी" },
  { key: "mine", label: "मेरी खबरें" },
  { key: "DRAFT", label: "मसौदे" },
  { key: "IN_REVIEW", label: "जाँच में" },
  { key: "CHANGES_REQUESTED", label: "वापस भेजी" },
  { key: "APPROVED", label: "मंज़ूर" },
  { key: "SCHEDULED", label: "समय तय" },
  { key: "RELEASED", label: "प्रकाशित" },
];

type Page = { data: QueueRow[]; counts?: Record<string, number>; nextCursor?: string | null };

export default function AdminArticlesPage() {
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  // Only the newest request may update the list.
  const latest = useRef(0);

  const load = useCallback(
    (cursor?: string) => {
      const request = ++latest.current;
      const params = new URLSearchParams();
      if (filter === "mine") params.set("mine", "true");
      else if (filter) params.set("state", filter);
      if (query.trim()) params.set("q", query.trim());
      if (cursor) params.set("cursor", cursor);
      return api.get<Page>(`/api/admin/articles?${params}`).then(
        (next) => {
          if (request !== latest.current) return;
          setPage((old) => (cursor && old ? { ...next, data: [...old.data, ...next.data] } : next));
          setError("");
          setState("ready");
        },
        (err) => {
          if (request !== latest.current) return;
          setError(errorMessage(err, "खबरें लोड नहीं हो सकीं।"));
          setState("ready");
        },
      );
    },
    [filter, query],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(), query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, query]);

  const columns: Column<QueueRow>[] = [
    {
      label: "स्थिति",
      plain: true,
      cell: (a) => {
        const [status, label] = a.publication === "WITHDRAWN" ? (["withdrawn", undefined] as const) : stateChip(a.state);
        return <StatusChip status={status}>{label}</StatusChip>;
      },
    },
    { label: "खबर", plain: true, cell: (a) => <span className="font-heading text-headline-list">{a.title}</span> },
    { label: "लेखक", cell: (a) => a.author || "—" },
    { label: "समय", cell: (a) => formatDate(a.updatedAt, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) },
    {
      label: "काम",
      plain: true,
      cell: (a) => (
        <Link href={`/admin/articles/${a.id}`} className={buttonClass("secondary")} aria-label={`${a.title} खोलें`}>
          खोलें
        </Link>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="संपादकीय कतार">
        <Input type="search" aria-label="शीर्षक या लेखक" placeholder="शीर्षक या लेखक" value={query} onChange={(e) => setQuery(e.target.value)} />
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Link href="/admin/articles/new" className={buttonClass("primary", "min-h-20 !justify-start")}>
          <PenLine aria-hidden />
          नई खबर लिखें
        </Link>
        <Link href="/admin/editions/new" className={buttonClass("dark", "min-h-20 !justify-start")}>
          <FileUp aria-hidden />
          नया अंक अपलोड करें
        </Link>
      </div>
      <div role="group" aria-label="स्थिति से छाँटें" className="mb-4 flex flex-wrap gap-2">
        {filters.map((f) => (
          <FilterChip
            key={f.key}
            selected={filter === f.key}
            count={page?.counts?.[f.key]}
            onClick={() => {
              setFilter(f.key);
              setState("loading");
            }}
          >
            {f.label}
          </FilterChip>
        ))}
      </div>
      {error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : (
        <>
          <DataTable
            caption="खबरें"
            columns={columns}
            rows={page?.data ?? []}
            rowKey={(a) => a.id}
            state={state}
            empty={{ title: "यहाँ कोई खबर नहीं है", text: query ? "दूसरे शब्द से खोजें।" : "इस स्थिति में अभी कुछ नहीं है।" }}
          />
          {state === "ready" && page?.nextCursor && (
            <Button variant="secondary" className="mt-4" onClick={() => void load(page.nextCursor!)}>
              और खबरें
            </Button>
          )}
        </>
      )}
    </>
  );
}
