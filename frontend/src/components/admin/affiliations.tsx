"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { controlClass, Field, Input, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import type { SubjectOption } from "@/lib/subjects";

export type Affiliation = {
  organisationId: number; role: string; startsOn: string; endsOn: string | null; evidence: string;
  organisation?: SubjectOption;
};
export type DraftAffiliation = Affiliation & { key: number };

export default function Affiliations({ value, change }: { value: DraftAffiliation[]; change: (rows: DraftAffiliation[]) => void }) {
  const [q, setQ] = useState("");
  const [organisations, setOrganisations] = useState<SubjectOption[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get<{ data: SubjectOption[] }>(`/api/admin/subjects/options?${new URLSearchParams({ kind: "ORGANISATION", q })}`, { signal: controller.signal })
        .then(({ data }) => { setOrganisations(data); setError(""); },
          (err) => { if (!controller.signal.aborted) setError(errorMessage(err, "संस्थाओं की सूची नहीं खुली।")); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [q]);
  const revise = (key: number, edit: Partial<DraftAffiliation>) => change(value.map((row) => row.key === key ? { ...row, ...edit } : row));
  return <details>
    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Organisation roles and dates</summary>
    <div className="grid gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      {!!value.length && <Field label="Search organisations">{(p) => <Input {...p} maxLength={150} value={q} onChange={(event) => setQ(event.target.value)} />}</Field>}
      {value.map((row) => <fieldset key={row.key} className="grid gap-3 border-t border-border pt-3">
        <legend className="sr-only">Organisation and role</legend>
        <Field label="Organisation">{(p) => <select {...p} className={controlClass} required value={row.organisationId || ""} onChange={(event) => {
          const organisation = organisations.find((item) => item.id === Number(event.target.value));
          revise(row.key, { organisation, organisationId: organisation?.id ?? 0 });
        }}>
          <option value="">Select</option>
          {row.organisation && !organisations.some((item) => item.id === row.organisationId) && <option value={row.organisationId}>{row.organisation.name}</option>}
          {organisations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}</Field>
        <Field label="Position or role">{(p) => <Input {...p} required maxLength={150} value={row.role} onChange={(event) => revise(row.key, { role: event.target.value })} />}</Field>
        <Field label="From date">{(p) => <Input {...p} type="date" required value={row.startsOn} onChange={(event) => revise(row.key, { startsOn: event.target.value })} />}</Field>
        <Field label="To date">{(p) => <Input {...p} type="date" min={row.startsOn} value={row.endsOn ?? ""} onChange={(event) => revise(row.key, { endsOn: event.target.value || null })} />}</Field>
        <Field label="Record or evidence" help="यह सिर्फ संपादन टीम देख सकती है।">
          {(p) => <Textarea {...p} required rows={2} maxLength={1500} value={row.evidence} onChange={(event) => revise(row.key, { evidence: event.target.value })} />}
        </Field>
        <Button className="justify-self-start" variant="text" onClick={() => change(value.filter((item) => item.key !== row.key))}>Remove role</Button>
      </fieldset>)}
      <Button className="justify-self-start" variant="secondary" disabled={value.length >= 30} onClick={() => change([...value, {
        key: 1 + Math.max(0, ...value.map(({ key }) => key)), organisationId: 0, role: "", startsOn: "", endsOn: null, evidence: "",
      }])}>Add organisation role</Button>
    </div>
  </details>;
}
