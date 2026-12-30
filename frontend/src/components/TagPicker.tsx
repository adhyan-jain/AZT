"use client";

import { useState } from "react";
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
  endpoint: string; // e.g. "/api/regions"
  chipClassName: string; // selected-chip color classes
}

export default function TagPicker({
  label,
  options,
  selectedIds,
  onSelectedChange,
  onOptionsChange,
  endpoint,
  chipClassName,
}: TagPickerProps) {
  const [managing, setManaging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  const selected = options.filter((o) => selectedIds.includes(String(o.id)));
  const unselected = options.filter((o) => !selectedIds.includes(String(o.id)));

  function removeSelected(id: number) {
    onSelectedChange(selectedIds.filter((x) => x !== String(id)));
  }

  function addSelected(id: number) {
    if (!selectedIds.includes(String(id))) {
      onSelectedChange([...selectedIds, String(id)]);
    }
  }

  async function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    setError("");
    try {
      const res = await api.post<{ data: TaxonomyOption }>(endpoint, { name });
      onOptionsChange([...options, res.data].sort((a, b) => a.name.localeCompare(b.name)));
      addSelected(res.data.id);
      setNewName("");
      setCreating(false);
    } catch (err) {
      setError(errorMessage(err, "Could not create."));
    }
  }

  function startEdit(option: TaxonomyOption) {
    setEditingId(option.id);
    setEditName(option.name);
    setError("");
  }

  async function saveEdit(id: number) {
    const name = editName.trim();
    if (!name) return;
    setBusyId(id);
    setError("");
    try {
      const res = await api.put<{ data: TaxonomyOption }>(`${endpoint}/${id}`, { name });
      onOptionsChange(
        options
          .map((o) => (o.id === id ? res.data : o))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditingId(null);
    } catch (err) {
      setError(errorMessage(err, "Could not rename."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(option: TaxonomyOption) {
    if (
      !confirm(
        `Delete "${option.name}"? This removes it from every article it's tagged on. This can't be undone.`,
      )
    ) {
      return;
    }
    setBusyId(option.id);
    setError("");
    try {
      await api.delete(`${endpoint}/${option.id}`);
      onOptionsChange(options.filter((o) => o.id !== option.id));
      removeSelected(option.id);
    } catch (err) {
      setError(errorMessage(err, "Could not delete."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-semibold text-charcoal">{label}</label>
        <button
          type="button"
          onClick={() => setManaging((m) => !m)}
          className="text-xs text-muted hover:text-newspaper-red underline"
        >
          {managing ? "Done" : "Manage"}
        </button>
      </div>

      {/* Selected chips */}
      <div className="flex flex-wrap gap-2 mb-2">
        {selected.map((option) => (
          <span
            key={option.id}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium border ${chipClassName}`}
          >
            {option.name}
            <button
              type="button"
              onClick={() => removeSelected(option.id)}
              aria-label={`Remove ${option.name}`}
              className="hover:opacity-70"
            >
              ×
            </button>
          </span>
        ))}
        {selected.length === 0 && (
          <span className="text-xs text-muted italic">None selected</span>
        )}
      </div>

      {!managing && (
        <div className="flex items-center gap-2 flex-wrap">
          {unselected.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) addSelected(Number(e.target.value));
              }}
              className="border border-border px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-newspaper-red"
            >
              <option value="">+ Add existing...</option>
              {unselected.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          )}

          {creating ? (
            <span className="inline-flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreate();
                  }
                  if (e.key === "Escape") setCreating(false);
                }}
                placeholder={`New ${label.toLowerCase()} name`}
                className="border border-border px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-newspaper-red"
              />
              <button
                type="button"
                onClick={handleCreate}
                className="px-2 py-1.5 bg-newspaper-red text-white text-xs font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setNewName("");
                  setError("");
                }}
                className="px-2 py-1.5 border border-border text-xs"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="px-2 py-1.5 border border-dashed border-border text-xs font-medium text-muted hover:border-newspaper-red hover:text-newspaper-red"
            >
              + New
            </button>
          )}
        </div>
      )}

      {managing && (
        <div className="border border-border bg-cream-dark p-3 space-y-1.5">
          {options.length === 0 && (
            <p className="text-xs text-muted italic">Nothing created yet.</p>
          )}
          {options.map((option) => (
            <div key={option.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 border border-border">
              {editingId === option.id ? (
                <>
                  <input
                    type="text"
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveEdit(option.id);
                      }
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="flex-1 border border-border px-2 py-1 text-xs bg-white focus:outline-none focus:border-newspaper-red"
                  />
                  <button
                    type="button"
                    disabled={busyId === option.id}
                    onClick={() => saveEdit(option.id)}
                    className="text-xs font-semibold text-newspaper-red hover:underline disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="text-xs text-muted hover:underline"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <span className="text-xs text-charcoal flex-1">{option.name}</span>
                  <button
                    type="button"
                    onClick={() => startEdit(option)}
                    className="text-xs text-muted hover:text-newspaper-red"
                    aria-label={`Rename ${option.name}`}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={busyId === option.id}
                    onClick={() => handleDelete(option)}
                    className="text-xs text-red-600 hover:underline disabled:opacity-50"
                    aria-label={`Delete ${option.name}`}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-red-600 mt-1.5">{error}</p>}
    </div>
  );
}
