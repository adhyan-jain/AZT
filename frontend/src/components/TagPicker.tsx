"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";

export interface TaxonomyOption {
  id: number;
  name: string;
  slug: string;
}

interface TagPickerProps {
  label: string;
  options: TaxonomyOption[];
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
  onOptionsChange: (options: TaxonomyOption[]) => void;
  endpoint?: string; // e.g. "/api/regions"
}

const byName = (a: TaxonomyOption, b: TaxonomyOption) => a.name.localeCompare(b.name, "hi");

export default function TagPicker({ label, options, selectedIds, onSelectedChange, onOptionsChange, endpoint }: TagPickerProps) {
  const [managing, setManaging] = useState(false);
  // null: not typing. { id: undefined }: creating. { id }: renaming.
  const [draft, setDraft] = useState<{ id?: number; name: string } | null>(null);
  const [doomed, setDoomed] = useState<TaxonomyOption | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    onSelectedChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);

  async function save() {
    const name = draft?.name.trim();
    if (!draft || !name || busy || !endpoint) return;
    setBusy(true);
    setError("");
    try {
      if (draft.id === undefined) {
        const res = await api.post<{ data: TaxonomyOption }>(endpoint, { name });
        onOptionsChange([...options, res.data].sort(byName));
        onSelectedChange([...selectedIds, String(res.data.id)]);
      } else {
        const res = await api.put<{ data: TaxonomyOption }>(`${endpoint}/${draft.id}`, { name });
        onOptionsChange(options.map((o) => (o.id === draft.id ? res.data : o)).sort(byName));
      }
      setDraft(null);
    } catch (err) {
      setError(errorMessage(err, "सहेजा नहीं जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!doomed || !endpoint) return;
    setBusy(true);
    setError("");
    try {
      await api.delete(`${endpoint}/${doomed.id}`);
      onOptionsChange(options.filter((o) => o.id !== doomed.id));
      onSelectedChange(selectedIds.filter((x) => x !== String(doomed.id)));
    } catch (err) {
      setError(errorMessage(err, "मिटाया नहीं जा सका।"));
    } finally {
      setBusy(false);
      setDoomed(null);
    }
  }

  return (
    <fieldset className="min-w-0">
      <legend className="text-ui font-bold">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {!managing &&
          options.map((o) => {
            const selected = selectedIds.includes(String(o.id));
            return (
              <FilterChip key={o.id} selected={selected} onClick={() => toggle(String(o.id))}>
                {selected && <Check aria-hidden className="size-4" />}
                {o.name}
              </FilterChip>
            );
          })}
        {endpoint && !managing && (
          <Button variant="text" onClick={() => setDraft({ name: "" })}>
            <Plus aria-hidden className="size-4" /> नया
          </Button>
        )}
        {endpoint && options.length > 0 && (
          <Button
            variant="text"
            onClick={() => {
              setManaging((m) => !m);
              setDraft(null);
            }}
          >
            {managing ? "हो गया" : "सूची बदलें"}
          </Button>
        )}
      </div>

      {managing && (
        <ul className="mt-2 border border-border bg-paper">
          {options.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1 last:border-0">
              <span className="min-w-0 flex-1 break-words">{o.name}</span>
              <Button variant="text" onClick={() => setDraft({ id: o.id, name: o.name })} aria-label={`${o.name} का नाम बदलें`}>
                नाम बदलें
              </Button>
              <Button variant="text" onClick={() => setDoomed(o)} aria-label={`${o.name} मिटाएँ`}>
                मिटाएँ
              </Button>
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            autoFocus
            aria-label={draft.id === undefined ? `${label}: नया नाम` : `${label}: बदला हुआ नाम`}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
              if (e.key === "Escape") setDraft(null);
            }}
            className="max-w-xs"
          />
          <Button variant="dark" busy={busy} onClick={save}>
            नाम सहेजें
          </Button>
          <Button variant="secondary" onClick={() => setDraft(null)}>
            रद्द करें
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1.5 text-meta text-newspaper-red">
          {error}
        </p>
      )}

      <ConfirmDialog
        open={!!doomed}
        title="नाम मिटाएँ?"
        text={`"${doomed?.name}" हर उस खबर से हट जाएगा जिस पर लगा है। इसे वापस नहीं लाया जा सकता।`}
        confirmLabel="मिटाएँ"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </fieldset>
  );
}
