"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/admin/page-parts";
import { buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { api, errorMessage } from "@/lib/api";
import { issueRange } from "@/lib/issues";

interface Edition {
  id: number;
  title: string;
  slug: string;
  startDate: string;
  endDate: string;
  publication?: "UNRELEASED" | "LIVE" | "WITHDRAWN";
}

export default function AdminEditionsPage() {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      api.get<{ data: Edition[] }>("/api/admin/editions").then(
        (res) => {
          setEditions(res.data);
          setError("");
          setState("ready");
        },
        (err) => {
          setError(errorMessage(err, "अंक लोड नहीं हो सके।"));
          setState("ready");
        },
      ),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const upload = (
    <Link href="/admin/editions/new" className={buttonClass()}>
      अंक अपलोड करें
    </Link>
  );
  const columns: Column<Edition>[] = [
    { label: "अंक", plain: true, cell: (e) => <span className="font-heading text-headline-list">{e.title}</span> },
    { label: "अवधि", cell: (e) => (e.startDate && e.endDate ? issueRange(e) : "तारीख तय नहीं") },
    {
      label: "स्थिति",
      cell: (e) =>
        e.publication === "LIVE" ? <StatusChip status="published" /> : e.publication === "WITHDRAWN" ? <StatusChip status="withdrawn" /> : <StatusChip status="draft">अप्रकाशित</StatusChip>,
    },
    {
      label: "काम",
      plain: true,
      cell: (e) => (
        <Link href={`/admin/editions/${e.id}`} className={buttonClass("secondary")} aria-label={`${e.title} खोलें`}>
          खोलें
        </Link>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="प्रकाशन">{upload}</PageHeader>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          caption="अपलोड किए गए अंक"
          columns={columns}
          rows={editions}
          rowKey={(e) => e.id}
          state={state}
          empty={{ title: "अभी कोई अंक नहीं है", text: "पहला अंक अपलोड करें।", action: upload }}
        />
      )}
    </>
  );
}
