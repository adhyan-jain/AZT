"use client";

import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, Notice, PageHeader } from "@/components/admin/page-parts";
import { documents } from "@/components/admin/site-document-fields";
import { Choice, siteDesk, useDesk } from "@/components/admin/site-fields";
import { RevisionDesk } from "@/components/admin/site-revisions";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";

function LinkChecks() {
  const { data, error, reload } = useDesk<{ status: string | null; result: { createdAt: string; checked: number; broken: { source: string; href: string }[] } | null }>(`${siteDesk}/links`);
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = data?.status === "QUEUED" || data?.status === "RUNNING";
  if (error) return <ErrorState message={errorMessage(error, "लिंक की जाँच नहीं खुली।")} onRetry={reload} />;
  if (!data) return <LoadingState />;
  return <section className="space-y-3">
    <h2 className="font-heading text-headline-story">लिंक की जाँच</h2>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy || pending} onClick={() => {
        setBusy(true);
        setWarning("");
        void api.post(`${siteDesk}/links`, {}).then(reload, (err) => setWarning(errorMessage(err, "जाँच शुरू नहीं हुई।"))).finally(() => setBusy(false));
      }}>जाँच शुरू करें</Button>
      <Button variant="secondary" onClick={reload}>स्थिति देखें</Button>
    </div>
    {pending && <Notice tone="info">जाँच बाकी है।</Notice>}
    {(warning || data.status === "DEAD") && <Notice tone="error">{warning || "जाँच पूरी नहीं हुई।"}</Notice>}
    {data.result ? <>
      <p>{formatDate(data.result.createdAt, { dateStyle: "short", timeStyle: "short" })} · {data.result.checked} लिंक जाँचे गए।</p>
      {data.result.broken.length ? <ul className="list-disc space-y-2 pl-5">{data.result.broken.map(({ source, href }) =>
        <li key={JSON.stringify([source, href])} className="break-all"><strong>{source === "menus" ? "मेन्यू" : source === "footer" ? "पादलेख" : source === "publication" ? "प्रकाशन विवरण" : source}</strong> · {href}</li>)}</ul>
        : <Notice tone="success">कोई टूटा लिंक नहीं मिला।</Notice>}
    </> : <EmptyState title="अभी कोई जाँच पूरी नहीं हुई" />}
  </section>;
}

export default function SiteDeskPage() {
  const [section, setSection] = useState<keyof typeof documents | "links">("home");
  return <>
    <PageHeader title="वेबसाइट" />
    <div className="mb-4">
      <Choice label="क्या संपादित करें" value={section} onChange={(e) => setSection(e.target.value as typeof section)}
        options={[...Object.entries(documents).map(([value, label]) => ({ value, label })), { value: "links", label: "लिंक की जाँच" }]} />
    </div>
    {section === "links" ? <LinkChecks /> : <RevisionDesk key={section} section={section} slug={section} />}
  </>;
}
