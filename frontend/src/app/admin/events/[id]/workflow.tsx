"use client";

import { useState, type FormEvent } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { eventStates, type FieldErrors } from "@/lib/events";
import { eventFieldErrors } from "@/lib/events-api";
import { datePayload, ScheduleFields } from "../details-form";
import type { Saved, StaffEvent } from "../types";

export type EventChange = (action: string, payload?: object) => Promise<Saved>;
const labels = {
  publish: "प्रकाशित करें", open: "पंजीकरण खोलें", close: "पंजीकरण बंद करें", postpone: "स्थगित करें",
  cancel: "रद्द करें", complete: "पूरा चिह्नित करें", delete: "हटाएँ", restore: "वापस लाएँ",
};

export function eventCommand(event: StaffEvent, action: string, payload: object = {}) {
  return api.post<{ data: Saved }>(`/api/admin/events/${event.id}/actions/${action}`, {
    ...payload, expectedVersion: event.version,
  }).then(({ data }) => data);
}

export function Workflow({ event, change, busy }: { event: StaffEvent; change: EventChange; busy: boolean }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [moving, setMoving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const published = event.state === "PUBLISHED";
  const postponed = event.state === "POSTPONED";
  const canReschedule = !event.deletedAt && (published || postponed);
  const actions: { action: keyof typeof labels; blocked?: string; note?: boolean }[] = event.deletedAt ? [{ action: "restore" }] : [
    ...(event.state === "DRAFT" ? [{ action: "publish" } as const] : []),
    { action: event.registrationOpen ? "close" : "open", blocked: published ? undefined : "पहले कार्यक्रम प्रकाशित करें" },
    ...(published ? [{ action: "postpone", note: true }, { action: "complete" }] as const : []),
    ...(published || postponed ? [{ action: "cancel", note: true }] as const : []),
    { action: "delete", blocked: event.entries.length ? "इस कार्यक्रम में पंजीकरण हैं" : undefined },
  ];

  async function run(action: string, data?: object) {
    setError(""); setErrors({});
    try {
      await change(action, data);
      setMoving(false);
    } catch (err) {
      setErrors(eventFieldErrors(err));
      setError(errorMessage(err, "बदलाव सहेजा नहीं जा सका।"));
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    void run("reschedule", { ...datePayload(values), reason: String(values.get("reason") ?? "").trim() });
  }

  return (
    <section aria-label="कार्यक्रम की स्थिति" className="mb-5 space-y-3 border-b border-border-dark pb-4">
      <p className="font-semibold">{event.deletedAt ? "हटाया गया" : eventStates[event.state]}</p>
      {event.publicNote && <p>{event.publicNote}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-start gap-3">
        {actions.map(({ action, blocked, note }) => (
          <div key={action}>
            <Button variant={action === "delete" || action === "cancel" ? "danger" : "secondary"} disabled={busy || !!blocked} onClick={() => setAsk({
              title: labels[action], text: note ? "यह संदेश वेबसाइट पर दिखाई देगा।" : event.title, confirm: labels[action],
              note: note ? { label: "सार्वजनिक संदेश" } : undefined,
              run: (_, reason) => void run(action, note ? { reason } : undefined),
            })}>{labels[action]}</Button>
            {blocked && <p className="max-w-48 text-meta text-muted">{blocked}</p>}
          </div>
        ))}
        {canReschedule && <Button variant="secondary" disabled={busy} onClick={() => setMoving(!moving)} aria-expanded={moving}>
          नई तारीख तय करें
        </Button>}
      </div>
      {moving && (
        <form onSubmit={submit} className="grid max-w-2xl gap-3 border border-border p-4">
          <ScheduleFields event={event} errors={errors} />
          <Field label="नई तारीख का सार्वजनिक संदेश" error={errors.reason}>
            {(p) => <Textarea {...p} required maxLength={500} name="reason" rows={2} />}
          </Field>
          <Button type="submit" busy={busy} className="justify-self-start">नई तारीख सहेजें</Button>
        </form>
      )}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </section>
  );
}
