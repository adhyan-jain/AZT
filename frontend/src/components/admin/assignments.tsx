"use client";

import { useState } from "react";
import { Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";
import type { Assignment, Id, StaffOption, StoryAssignmentRole } from "@/types/api";

export const assignmentRoles = { AUTHOR: "Author", EDITOR: "Editor", REVIEWER: "Reviewer" };
export const roleOptions = Object.entries(assignmentRoles).map(([value, label]) => ({ value, label }));
export type StoryOptions = Record<StoryAssignmentRole, StaffOption[]>;
export const staffOptions = (staff: StaffOption[]) => staff.map(({ id, name }) => ({ value: String(id), label: name || `Staff member ${id}` }));

export type AssignmentWrite = (path: string, data: object, method?: "post" | "delete") => Promise<void>;

export default function Assignments({ assignments, id, kind, edit, write }: {
  assignments: Assignment[]; id: Id; kind: "articles" | "editions"; edit: boolean; write: AssignmentWrite;
}) {
  const story = kind === "articles";
  const [options, setOptions] = useState<StoryOptions | StaffOption[] | null>(null);
  const [role, setRole] = useState<StoryAssignmentRole>("AUTHOR");
  const [userId, setUser] = useState("");
  const [dueAt, setDue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/api/${kind}/${id}/assignments`;

  const eligible = options ? Array.isArray(options) ? options : options[role] : [];
  const available = eligible.filter((user) => !assignments.some((a) => a.userId === user.id && (!story || a.role === role)));

  async function loadOptions() {
    setBusy(true);
    setError("");
    try {
      const url = story ? `/api/admin/articles/assignment-options?ids=${id}` : `/api/admin/editions/${id}/assignment-options`;
      setOptions((await api.get<{ data: StoryOptions | StaffOption[] }>(url)).data);
    } catch (err) {
      setError(errorMessage(err, "कर्मचारियों की सूची नहीं मिली।"));
    } finally {
      setBusy(false);
    }
  }

  async function change(path: string, data: object, method?: "delete") {
    setBusy(true);
    setError("");
    try {
      await write(path, data, method);
      setUser("");
      setDue("");
      setNote("");
    } catch (err) {
      setError(errorMessage(err, "काम नहीं बदला जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Assignments" className="@container my-6 flex flex-col gap-3 border-t border-border-dark pt-4">
      <h2 className="font-heading text-section">Assigned work</h2>
      {!assignments.length && <p>अभी किसी को नहीं सौंपा गया है।</p>}
      <ul className="flex flex-col gap-2">
        {assignments.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3">
            <div>
              <p>{a.user.name || `Staff member ${a.userId}`}{a.role && `, ${assignmentRoles[a.role]}`}</p>
              {a.dueAt && <p className="text-meta">Deadline {formatDateTime(a.dueAt)}</p>}
              {a.note && <p className="text-meta">{a.note}</p>}
              {a.user.status !== "ACTIVE" && <p className="text-meta text-newspaper-red">नया assignee चुनें।</p>}
            </div>
            {edit && <Button variant="secondary" disabled={busy} aria-label={`Remove assignment for ${a.user.name || "staff member"}`}
              onClick={() => void change(`${path}/${a.id}`, {}, "delete")}>Remove assignment</Button>}
          </li>
        ))}
      </ul>
      {error && <Notice tone="error">{error}</Notice>}
      {edit && !options && <Button className="self-start" variant="secondary" busy={busy} onClick={loadOptions}>Assign</Button>}
      {edit && options && (
        <form className="grid gap-3 @lg:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          if (available.some((u) => String(u.id) === userId)) void change(path, {
            userId: Number(userId), ...(story ? { role } : {}), dueAt: dueAt ? `${dueAt}:00+05:30` : undefined, note: note.trim() || undefined,
          });
        }}>
          {story && <Field label="Action">{(p) => <Select {...p} options={roleOptions} value={role}
            onValueChange={(value: StoryAssignmentRole) => { setRole(value); setUser(""); }} />}</Field>}
          <Field label="Staff member" help={!available.length ? "इस काम के लिए कोई सक्रिय कर्मचारी उपलब्ध नहीं है।" : undefined}>
            {(p) => <Select {...p} options={staffOptions(available)} value={userId} onValueChange={setUser} disabled={!available.length || busy} />}
          </Field>
          <Field label="Deadline" help="समय भारतीय समय के अनुसार भरें। यह ज़रूरी नहीं है।">
            {(p) => <Input {...p} type="datetime-local" value={dueAt} onChange={(e) => setDue(e.target.value)} />}
          </Field>
          <Field label="Note">{(p) => <Textarea {...p} maxLength={1000} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <div><Button type="submit" busy={busy} disabled={!available.some((u) => String(u.id) === userId)}>Assign</Button></div>
        </form>
      )}
    </section>
  );
}
