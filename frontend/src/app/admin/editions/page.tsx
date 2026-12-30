"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { issueRange } from "@/lib/issues";

interface Edition {
  id: number;
  title: string;
  slug: string;
  startDate: string;
  endDate: string;
}

export default function AdminEditionsPage() {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const [doomed, setDoomed] = useState<Edition | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      api.get<{ data: Edition[] }>("/api/editions").then(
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

  async function remove() {
    if (!doomed) return;
    setBusy(true);
    try {
      await api.delete(`/api/editions/${doomed.id}`);
      setEditions((all) => all.filter((e) => e.id !== doomed.id));
      toast({ message: "अंक मिटा दिया गया" });
    } catch (err) {
      toast({ message: errorMessage(err, "अंक मिटाया नहीं जा सका।") });
    } finally {
      setBusy(false);
      setDoomed(null);
    }
  }

  const upload = (
    <Link href="/admin/editions/new" className={buttonClass()}>
      अंक अपलोड करें
    </Link>
  );
  const columns: Column<Edition>[] = [
    { label: "अंक", plain: true, cell: (e) => <span className="font-heading text-headline-list">{e.title}</span> },
    { label: "अवधि", cell: (e) => (e.startDate && e.endDate ? issueRange(e) : "तारीख तय नहीं") },
    {
      label: "काम",
      plain: true,
      cell: (e) => (
        <div className="flex flex-wrap gap-2">
          <Link href={`/digital-paper/${e.slug}`} className={buttonClass("secondary")} aria-label={`${e.title} देखें`}>
            देखें
          </Link>
          <Button variant="text" onClick={() => setDoomed(e)} aria-label={`${e.title} मिटाएँ`}>
            मिटाएँ
          </Button>
        </div>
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
      <ConfirmDialog
        open={!!doomed}
        title="अंक मिटाएँ?"
        text={`"${doomed?.title}" और उसका अख़बार वेबसाइट से हट जाएगा। इसे वापस नहीं लाया जा सकता।`}
        confirmLabel="मिटाएँ"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </>
  );
}
