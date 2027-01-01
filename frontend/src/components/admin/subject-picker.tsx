"use client";

import { useEffect, useState } from "react";
import TagPicker from "@/components/TagPicker";
import { Notice } from "@/components/azt/messages";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { subjectKinds, type SubjectOption } from "@/lib/subjects";
import type { Id } from "@/types/api";

export default function SubjectPicker({ selected, initial, change }: {
  selected: Id[]; initial: SubjectOption[]; change: (value: number[]) => void;
}) {
  const [q, setQ] = useState("");
  const [available, setAvailable] = useState<SubjectOption[]>([]);
  const [remembered, setRemembered] = useState<SubjectOption[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get<{ data: SubjectOption[] }>(`/api/admin/subjects/options?${new URLSearchParams({ q })}`, { signal: controller.signal, stay: true })
        .then(({ data }) => { setAvailable(data); setError(""); },
          (err) => { if (!controller.signal.aborted) setError(errorMessage(err, "नामों की सूची नहीं खुली।")); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [q]);

  const picked = new Set(selected.map(Number));
  const shown = new Map([...initial, ...remembered].filter(({ id }) => picked.has(id)).map((item) => [item.id, item]));
  if (q.trim()) for (const item of available) shown.set(item.id, item);
  return <details open={selected.length ? true : undefined}>
    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">People, organisations and places in this story</summary>
    <Field label="Search names">{(p) => <Input {...p} type="search" maxLength={150} value={q} onChange={(event) => setQ(event.target.value)} />}</Field>
    {error && <Notice tone="error">{error}</Notice>}
    {q.trim() && !available.length && !error && <p>कोई नाम नहीं मिला।</p>}
    {!!shown.size && <TagPicker label="Names linked to story" options={[...shown.values()].map((item) => ({ ...item, name: `${item.name} (${subjectKinds[item.kind].label})` }))}
      selectedIds={selected.map(String)} onOptionsChange={() => {}} onSelectedChange={(values) => {
        const ids = values.map(Number);
        setRemembered([...shown.values()].filter((item) => ids.includes(item.id)));
        change(ids);
      }} />}
  </details>;
}
