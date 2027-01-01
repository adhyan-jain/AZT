"use client";

import { useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { EmptyState, Notice } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { controlClass, Field, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { entryStates, showEventDate, type EntryState } from "@/lib/events";
import type { Entry, StaffEvent } from "../types";

const actions = [
  ["accept", "ACCEPTED", "Accept"], ["waitlist", "WAITLISTED", "Add to waitlist"], ["decline", "DECLINED", "Decline"],
  ["attend", "ATTENDED", "Mark as attended"], ["withdraw", "WITHDRAWN", "Withdraw"],
] as const;

export async function entryCommand(event: StaffEvent, entry: Entry, action: string, body: object = {}) {
  return (await api.post<{ data: { nextWaitlistedId: number | null } }>(
    `/api/admin/events/${event.id}/entries/${entry.id}/${action}`, { ...body, expectedVersion: entry.version },
  )).data;
}

type BulkResult = { id: number; error?: { messageHi: string }; data?: { nextWaitlistedId: number | null } };

export default function Entries({ event, refresh }: { event: StaffEvent; refresh: () => Promise<void> }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [report, setReport] = useState<BulkResult[]>([]);
  const [filter, setFilter] = useState<EntryState | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(entry: Entry, action: string, payload?: object) {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await entryCommand(event, entry, action, payload);
      await refresh();
      setNotice(data.nextWaitlistedId ? "पंजीकरण बदला। अगला नाम प्रतीक्षा सूची में देखें।" : "Registration save हो गया है।");
    } catch (err) {
      setError(errorMessage(err, "पंजीकरण सहेजा नहीं जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  async function bulk(action: "accept" | "decline") {
    setBusy(true); setReport([]); setNotice(""); setError("");
    try {
      const items = event.entries.filter(({ id }) => picked.includes(id)).map(({ id, version }) => ({ id, expectedVersion: version }));
      const { data } = await api.post<{ data: BulkResult[] }>(`/api/admin/events/${event.id}/entries/bulk`, { action, items });
      setReport(data);
      setPicked([]);
      await refresh();
    } catch (err) {
      setError(errorMessage(err, "चुने पंजीकरण बदल नहीं सके।"));
    } finally {
      setBusy(false);
    }
  }

  const visible = event.entries.filter(({ state }) => !filter || filter === state);
  if (filter === "WAITLISTED") {
    visible.sort((a, b) => (a.waitlistedAt ?? "").localeCompare(b.waitlistedAt ?? "") || a.id - b.id);
  }
  const name = (id: number) => event.entries.find((entry) => entry.id === id)?.participantName || `Registration ${id}`;
  const disabled = busy || !!event.deletedAt;
  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {event.deletedAt && <Notice tone="info">बदलाव से पहले कार्यक्रम वापस लाएँ।</Notice>}
      {event.nextWaitlisted && <Notice tone="info" action={
        <a className={buttonClass("secondary")} href={`#entry-${event.nextWaitlisted.id}`} onClick={() => setFilter("")}>View registration</a>
      }>Next on the waitlist {event.nextWaitlisted.participantName}</Notice>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Registration status">{(p) => <select {...p} className={controlClass} value={filter} onChange={(e) => setFilter(e.target.value as EntryState | "")}>
          <option value="">All</option>{Object.entries(entryStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>}</Field>
        {!event.deletedAt && <a className={buttonClass("secondary")} href={`/api/admin/events/${event.id}/attendance.csv`} download>Download attendance list</a>}
        {picked.length > 0 && (
          <>
            <Button disabled={disabled} variant="secondary" onClick={() => void bulk("accept")}>Accept selected ({picked.length})</Button>
            <Button disabled={disabled} variant="danger" onClick={() => setAsk({
              title: "Decline selected", text: `${picked.length} पंजीकरण चुने गए हैं।`, confirm: "Decline selected",
              run: () => void bulk("decline"),
            })}>Decline selected</Button>
          </>
        )}
      </div>
      {report.length > 0 && (
        <Notice tone={report.some((item) => item.error) ? "warning" : "success"}>
          <ul className="list-disc pl-4">{report.map(({ id, error }) => <li key={id}>{name(id)}: {error?.messageHi ?? "बदलाव save हो गया है।"}</li>)}</ul>
        </Notice>
      )}
      {!visible.length && <EmptyState title="No matching registrations" />}
      {visible.map((entry) => (
        <EntryCard key={entry.id} entry={entry} event={event} disabled={disabled} picked={picked.includes(entry.id)}
          choose={() => setPicked((ids) => ids.includes(entry.id) ? ids.filter((id) => id !== entry.id) : ids.length < 50 ? [...ids, entry.id] : ids)}
          selectionFull={picked.length >= 50} name={name} run={run} setAsk={setAsk} />
      ))}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

function EntryCard({ event, entry, disabled, picked, choose, selectionFull, name, run, setAsk }: {
  event: StaffEvent; entry: Entry; disabled: boolean; picked: boolean; choose: () => void; selectionFull: boolean;
  name: (id: number) => string; run: (entry: Entry, action: string, payload?: object) => Promise<void>; setAsk: (ask: Ask) => void;
}) {
  const [original, setOriginal] = useState("");
  const [note, setNote] = useState(entry.note ?? "");
  const band = event.ageBands.find(({ id }) => id === entry.ageBandId);
  const possible = actions.filter(([, target]) => entry.transitionTargets.includes(target));
  const duplicateAllowed = entry.state === "DECLINED" || !entry.actions.DECLINED;
  if (entry.redactedAt) return <article id={`entry-${entry.id}`} className="border border-border p-4">
    <h3 className="font-bold">Registrations {entry.id}</h3><p>निजी जानकारी मिटा दी गई है।</p>
  </article>;
  return (
    <article id={`entry-${entry.id}`} className="space-y-3 border border-border-dark bg-paper p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-headline-list">{entry.participantName}</h3>
        <p className="font-semibold">{entryStates[entry.state]}</p>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 text-ui">
        <div><dt className="font-semibold">Reference</dt><dd>{entry.reference}</dd></div>
        <div><dt className="font-semibold">Region</dt><dd>{entry.locality}</dd></div>
        {entry.phone && <div><dt className="font-semibold">Phone</dt><dd>{entry.phone}</dd></div>}
        {entry.email && <div className="min-w-0"><dt className="font-semibold">Email</dt><dd className="break-all">{entry.email}</dd></div>}
        {band && <div><dt className="font-semibold">Age group</dt><dd>{band.label}</dd></div>}
        {entry.dateOfBirth && <div><dt className="font-semibold">Date of birth</dt><dd>{showEventDate(entry.dateOfBirth, true)}</dd></div>}
        {entry.guardianName && <div><dt className="font-semibold">Guardian</dt><dd>{entry.guardianName}, {entry.guardianPhone}</dd></div>}
        {entry.isMinor && <div><dt className="font-semibold">Guardian consent</dt><dd>{entry.guardianConsentAt ? "Consent received" : "Consent pending"}</dd></div>}
        {entry.waitlistedAt && <div><dt className="font-semibold">Time added to waitlist</dt><dd>{showEventDate(entry.waitlistedAt)}</dd></div>}
        {entry.duplicateOfId && <div><dt className="font-semibold">Original registration</dt><dd>{name(entry.duplicateOfId)}</dd></div>}
      </dl>
      {!entry.actions.ACCEPTED || !entry.actions.DECLINED ? (
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={picked} disabled={disabled || (!picked && selectionFull)} onChange={choose} className="size-5 accent-newspaper-red" />
          Select for bulk edit
        </label>
      ) : null}
      {(possible.length > 0 || duplicateAllowed) && (
        <Field label="Private note" help="Registration बदलने पर note save होगा।">
          {(p) => <Textarea {...p} rows={2} disabled={disabled} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      )}
      <div className="flex flex-wrap items-start gap-2">
        {possible.map(([action, target, label]) => (
          <div key={action}>
            <Button variant="secondary" disabled={disabled || !!entry.actions[target]} onClick={() => {
              if (action === "withdraw" || action === "decline") {
                setAsk({ title: label, text: entry.participantName, confirm: label, run: () => void run(entry, action, { note }) });
              } else void run(entry, action, { note });
            }}>{label}</Button>
            {entry.actions[target] && <p className="max-w-48 text-meta text-muted">{entry.actions[target]}</p>}
          </div>
        ))}
        <Button disabled={disabled} variant="danger" onClick={() => setAsk({
          title: "Delete private details", text: "नाम, संपर्क और सहमति स्थायी रूप से मिट जाएँगे।", confirm: "Delete private details",
          run: () => void run(entry, "redact"),
        })}>Delete private details</Button>
      </div>
      {duplicateAllowed && !entry.duplicateOfId && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Original registration">
            {(p) => <select {...p} className={controlClass} value={original} disabled={disabled} onChange={(e) => setOriginal(e.target.value)}>
              <option value="">Select</option>
              {event.entries.filter((item) => item.id !== entry.id && !item.duplicateOfId && !item.redactedAt).map((item) => (
                <option key={item.id} value={item.id}>{item.participantName} ({item.reference})</option>
              ))}
            </select>}
          </Field>
          <Button variant="secondary" disabled={disabled || !original}
            onClick={() => void run(entry, "duplicate", { duplicateOfId: Number(original), note })}>Mark as duplicate</Button>
        </div>
      )}
    </article>
  );
}
