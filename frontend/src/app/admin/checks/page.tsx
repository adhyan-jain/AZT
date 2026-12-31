"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { adminApi, Choices, Pager, State, timeText } from "@/components/admin/operations-ui";
import { useDesk } from "@/components/admin/site-fields";
import { Button, buttonClass } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { api, errorMessage } from "@/lib/api";

const tabs = [
  { value: "alt", label: "तस्वीर का विवरण", right: "revision.view" },
  { value: "rights", label: "इस्तेमाल की अनुमति", right: "site.manage" },
  { value: "consent", label: "सहमति", right: "event.manage" },
  { value: "links", label: "टूटे लिंक", right: "site.manage" },
] as const;
type Tab = (typeof tabs)[number]["value"];
type Check = { id: string; label: string; detail: string; href: string };

export default function ChecksPage() {
  const { access, user } = useAuth();
  const options = tabs.filter(({ right }) => user?.role === "ADMIN" || access.permissions.includes(right));
  return <><PageHeader title="Missing Details" text="जिन चीज़ों में कुछ लिखना या ठीक करना बाकी है।" />{options.length ? <Checks options={options} /> : <NoAccess />}</>;
}

function Checks({ options }: { options: readonly (typeof tabs)[number][] }) {
  const [choice, setChoice] = useState<Tab>(options[0].value);
  const kind = options.some(({ value }) => value === choice) ? choice : options[0].value;
  const [page, setPage] = useState(1);
  const [job, setJob] = useState<{ busy?: boolean; error?: string; sent?: boolean }>({});
  const request = useDesk<{ data: Check[]; next: boolean; checkedAt?: string | null }>(`${adminApi}/checks?kind=${kind}&page=${page}`, true);
  async function checkLinks() {
    setJob({ busy: true });
    try {
      await api.post(`${adminApi}/site/links`, {});
      setJob({ sent: true });
    } catch (error) {
      setJob({ error: errorMessage(error, "जाँच शुरू नहीं हुई।") });
    }
  }
  return <>
    <Choices options={options} selected={kind} onChange={(value) => { setChoice(value); setPage(1); }} />
    {kind === "links" && <div className="mb-3 flex flex-wrap gap-2">
      <Button busy={job.busy} onClick={() => void checkLinks()}>लिंक जाँचें</Button>
      <Button variant="secondary" onClick={request.reload}>नतीजे फिर देखें</Button>
    </div>}
    {kind === "links" && job.error && <Notice tone="error">{job.error}</Notice>}
    {kind === "links" && job.sent && <Notice tone="success">जाँच कतार में है। थोड़ी देर में नतीजे फिर देखें।</Notice>}
    <State request={request}>{(result) => <>
      {result.checkedAt && <p className="mb-3">पिछली जाँच: {timeText(result.checkedAt)}</p>}
      <DataTable caption="जाँच की सूची" rows={result.data} rowKey={(row) => row.id} empty={{
        title: kind === "links" && !result.checkedAt ? "लिंक की जाँच अभी नहीं हुई" : "कोई दिक्कत नहीं मिली",
      }} columns={[
        { label: "कहाँ", cell: (row) => <span className="wrap-anywhere">{row.label}</span> },
        { label: "दिक्कत", cell: (row) => <span className="wrap-anywhere">{row.detail}</span> },
        { label: "काम", plain: true, cell: (row) => <Link href={row.href} className={buttonClass("secondary")}>खोलकर ठीक करें</Link> },
      ]} />
      <Pager previous={page > 1 ? () => setPage(page - 1) : undefined} next={result.next ? () => setPage(page + 1) : undefined} />
    </>}</State>
  </>;
}
