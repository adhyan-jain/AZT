"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, Notice } from "@/components/admin/page-parts";
import { adminApi, numberText, resourceLabel, resourceLink, State, timeText } from "@/components/admin/operations-ui";
import { useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";

const path = `${adminApi}/notifications`;
const labels = { ASSIGNED: "काम सौंपा गया", RETURNED: "सुधार के लिए लौटा", APPROVED: "मंज़ूरी मिली",
  JOB_FAILED: "काम रुक गया", SCHEDULE_FAILED: "तय समय पर प्रकाशित नहीं हुआ" };
type Kind = keyof typeof labels;
type Note = { id: number; kind: Kind; resourceType: string; resourceId: number; createdAt: string; readAt: string | null };
type Notes = { enabled: boolean; unread: number; data: Note[]; preferences: { kind: Kind; enabled: boolean }[] };

export default function NotificationBell() {
  const request = useDesk<Notes>(path, true);
  const reload = request.reload;
  const [open, setOpen] = useState(false);
  const [update, setUpdate] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  useEffect(() => {
    const timer = window.setInterval(reload, 60_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  async function save(target: string, body: { read: boolean } | { enabled: boolean }, preference = false) {
    setUpdate({ busy: true });
    try {
      if (preference) await api.put(target, body);
      else await api.patch(target, body);
      setUpdate({ done: true });
      reload();
    } catch (error) {
      setUpdate({ error: errorMessage(error, "बदलाव नहीं सहेजा गया।") });
    }
  }
  const unread = request.data?.unread;
  return <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reload(); }}>
    <DialogTrigger className="on-dark fixed top-1.5 right-13 z-30 flex size-11 items-center justify-center rounded-control text-white hover:bg-white/10 md:top-1 md:right-auto md:left-[11.25rem]" aria-label={unread ? `सूचनाएँ, ${unread} नई` : "सूचनाएँ"}>
      <Bell aria-hidden className="size-5" />
      {unread ? <span aria-hidden className="absolute top-0.5 right-0 min-w-5 rounded-full bg-newspaper-red px-1 text-center text-xs font-bold">{unread > 99 ? "99+" : numberText(unread)}</span> : null}
    </DialogTrigger>
    <DialogContent title="सूचनाएँ">
      {update.error && <Notice tone="error">{update.error}</Notice>}
      {update.done && <span className="sr-only" role="status">बदलाव सहेज दिया गया।</span>}
      <State request={request}>{(notes) => <>
        {!notes.enabled ? <EmptyState title="सूचनाएँ बंद हैं" /> : notes.data.length ? <ul className="divide-y divide-border">
          {notes.data.map((note) => {
            const href = resourceLink(note.resourceType, note.resourceId);
            return <li key={note.id} className="space-y-1 py-2">
              <p className={note.readAt ? undefined : "font-bold"}>{resourceLabel(note.resourceType)}: {labels[note.kind]}</p>
              <p className="text-meta">{timeText(note.createdAt)}</p>
              <div className="flex flex-wrap items-center gap-2">
                {href && <Link className="inline-flex min-h-11 items-center px-2 underline" href={href} onClick={() => setOpen(false)}>खोलें</Link>}
                <Button variant="secondary" disabled={update.busy} onClick={() => void save(`${path}/${note.id}`, { read: !note.readAt })}>
                  {note.readAt ? "फिर नया करें" : "पढ़ लिया"}
                </Button>
              </div>
            </li>;
          })}
        </ul> : <EmptyState title="कोई सूचना नहीं है" />}
        <details className="mt-3 border-t border-border">
          <summary className="min-h-11 cursor-pointer py-2">कौन सी सूचनाएँ चाहिए</summary>
          {notes.preferences.map(({ kind, enabled }) => <Checkbox key={kind} label={labels[kind]} checked={enabled} disabled={update.busy}
            onCheckedChange={(value) => void save(`${path}/preferences/${kind}`, { enabled: value === true }, true)} />)}
        </details>
      </>}</State>
    </DialogContent>
  </Dialog>;
}
