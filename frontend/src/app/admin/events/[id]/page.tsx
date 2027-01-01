"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { eventHref, eventKinds } from "@/lib/events";
import DetailsForm from "../details-form";
import type { StaffEvent } from "../types";
import Entries from "./entries";
import { Gallery, Results } from "./publication";
import { eventCommand, Workflow } from "./workflow";

const tabs = { details: "Description", entries: "Registrations", results: "Results", gallery: "Gallery" };

export default function StaffEventPage() {
  const { id } = useParams<{ id: string }>();
  const [event, setEvent] = useState<StaffEvent>();
  const [error, setError] = useState<unknown>();
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback((signal?: AbortSignal) =>
    api.get<{ data: StaffEvent }>(`/api/admin/events/${encodeURIComponent(id)}`, { signal }), [id]);

  async function refresh() {
    const { data } = await load();
    setEvent(data);
    setError(undefined);
  }

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal).then(({ data }) => {
      if (ctrl.signal.aborted) return;
      setEvent(data);
      setError(undefined);
      if (new URLSearchParams(window.location.search).get("created") === "1") setNotice("Draft बन गया है।");
    }).catch((err) => { if (!ctrl.signal.aborted) setError(err); });
    return () => ctrl.abort();
  }, [load, retry]);

  if (errorStatus(error) === 403 || errorStatus(error) === 401) return <NoAccess />;
  if (errorStatus(error) === 404) return <EmptyState as="h1" title="Event unavailable" />;
  if (error) return <ErrorState message={errorMessage(error, "कार्यक्रम नहीं खुल सका।")} onRetry={() => {
    setError(undefined); setRetry((count) => count + 1);
  }} />;
  if (!event || String(event.id) !== id) return <LoadingState />;

  const current = event;
  async function change(action: string, payload?: object) {
    setBusy(true); setNotice("");
    try {
      const data = await eventCommand(current, action, payload);
      await refresh();
      if (!action.startsWith("approve-")) setNotice("बदलाव save हो गया है।");
      return data;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title={event.title} text={eventKinds[event.kind]}>
        <Link href="/admin/events" className={buttonClass("secondary")}>Events</Link>
        {event.state !== "DRAFT" && !event.deletedAt && <Link href={eventHref(event.slug)} className={buttonClass("secondary")}>View on website</Link>}
        <Button variant="secondary" busy={busy} onClick={async () => {
          setBusy(true);
          try { await refresh(); setNotice("Event फिर से load हो गया है।"); }
          catch (err) { setError(err); }
          finally { setBusy(false); }
        }}>Reload</Button>
      </PageHeader>
      {notice && <Notice tone="success">{notice}</Notice>}
      <Tabs defaultValue="details">
        <TabsList aria-label="Edit event">
          {Object.entries(tabs).map(([key, label]) => <TabsTrigger key={key} value={key}>{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent className="pt-4" value="details">
          <Workflow event={event} change={change} busy={busy} />
          <DetailsForm key={event.version} event={event} disabled={busy} onSave={async () => { await refresh(); setNotice("Details save हो गई हैं।"); }} />
        </TabsContent>
        <TabsContent className="pt-4" value="entries"><Entries event={event} refresh={refresh} /></TabsContent>
        <TabsContent className="pt-4" value="results"><Results event={event} change={change} refresh={refresh} /></TabsContent>
        <TabsContent className="pt-4" value="gallery"><Gallery event={event} change={change} refresh={refresh} /></TabsContent>
      </Tabs>
    </div>
  );
}
