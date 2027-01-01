"use client";

import Link from "next/link";
import { useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { DataTable, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { adminApi, Choices, dateText, Pager, State } from "@/components/admin/operations-ui";
import { useDesk } from "@/components/admin/site-fields";
import { Button, buttonClass } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { api, errorMessage } from "@/lib/api";

const tabs = [
  { value: "story", label: "Stories", rights: ["draft.edit", "article.purge", "publication.publish", "publication.correct"] },
  { value: "issue", label: "Issue", rights: ["publication.publish", "publication.correct"] },
  { value: "event", label: "Event", rights: ["event.manage"] },
  { value: "media", label: "Media", rights: ["site.manage"] },
] as const;
const related: Record<string, string> = { entries: "Registrations", stories: "Stories", events: "Event", submissions: "Reader messages", candidates: "Printed sections" };
type Tab = (typeof tabs)[number]["value"];
type Row = { id: string | number; title: string; at: string | null; version: number; impact: string; href: string;
  endpoint: string | null; republish?: boolean; references?: Record<string, number> };

export default function RestorePage() {
  const { access, user } = useAuth();
  const options = tabs.filter(({ value, rights }) => user?.role === "ADMIN" || (rights.some((right) => access.permissions.includes(right))
    && (value !== "story" || access.permissions.includes("revision.view"))
    && (value !== "issue" || ["revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"].some((key) => access.permissions.includes(key)))));
  return <><PageHeader title="Restore" text="हटाई हुई चीज़ें यहाँ से वापस ला सकते हैं।" />{options.length ? <Bin options={options} /> : <NoAccess />}</>;
}

function Bin({ options }: { options: readonly (typeof tabs)[number][] }) {
  const [choice, setChoice] = useState<Tab>(options[0].value);
  const kind = options.some(({ value }) => value === choice) ? choice : options[0].value;
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Row>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error?: string; done?: boolean }>({});
  const request = useDesk<{ data: Row[]; next: boolean }>(`${adminApi}/restore?kind=${kind}&page=${page}`, true);
  async function restore() {
    if (busy || !selected?.endpoint) return;
    setBusy(true);
    setResult({});
    try {
      await api.post(selected.endpoint, { expectedVersion: selected.version, ...(selected.republish ? { restore: true } : {}) });
      setResult({ done: true });
    } catch (error) {
      setResult({ error: errorMessage(error, "रिकॉर्ड वापस नहीं आया।") });
    } finally {
      setBusy(false);
      setSelected(undefined);
      request.reload();
    }
  }
  return <>
    <Choices options={options} selected={kind} onChange={(value) => { setChoice(value); setPage(1); setResult({}); }} />
    {result.done && <Notice tone="success">रिकॉर्ड वापस आ गया।</Notice>}
    {result.error && <Notice tone="error">{result.error}</Notice>}
    <State request={request}>{({ data, next }) => <>
      <DataTable caption="Removed and withdrawn records" rows={data} rowKey={(row) => row.id} empty={{ title: "No records to restore" }} columns={[
        { label: "Record", cell: (row) => <span className="wrap-anywhere">{row.title}</span> },
        { label: "Date removed", cell: (row) => row.at ? dateText(row.at) : "—" },
        { label: "What will be restored", cell: (row) => <>{row.impact}{row.references && <p>{Object.entries(row.references)
          .filter(([, count]) => count > 0).map(([key, count]) => `${count} ${related[key]}`).join(", ")}</p>}</> },
        { label: "Action", plain: true, cell: (row) => row.endpoint ? <Button variant="secondary" onClick={() => setSelected(row)}>Restore</Button>
          : <Link className={buttonClass("secondary")} href={row.href}>Open record</Link> },
      ]} />
      <Pager previous={page > 1 ? () => setPage(page - 1) : undefined} next={next ? () => setPage(page + 1) : undefined} />
    </>}</State>
    {selected && <ConfirmDialog open title="Restore" text={selected.impact} confirmLabel="Restore" busy={busy}
      onConfirm={() => void restore()} onClose={() => { if (!busy) setSelected(undefined); }} />}
  </>;
}
