"use client";

import { useEffect } from "react";

export type NewsDatePreset =
  | "all"
  | "lastMonth"
  | "last2Months"
  | "last3Months"
  | "lastYear"
  | "custom";

export interface NewsFilterState {
  datePreset: NewsDatePreset;
  authorQuery: string;
  customStartDate: string;
  customEndDate: string;
}

interface NewsFiltersModalProps {
  open: boolean;
  filters: NewsFilterState;
  onClose: () => void;
  onChange: (nextFilters: NewsFilterState) => void;
  onReset: () => void;
}

const presetOptions: Array<{ value: NewsDatePreset; label: string }> = [
  { value: "all", label: "सभी" },
  { value: "lastMonth", label: "पिछले 1 महीने" },
  { value: "last2Months", label: "पिछले 2 महीने" },
  { value: "last3Months", label: "पिछले 3 महीने" },
  { value: "lastYear", label: "पिछला 1 साल" },
  { value: "custom", label: "कस्टम रेंज" },
];

export default function NewsFiltersModal({
  open,
  filters,
  onClose,
  onChange,
  onReset,
}: NewsFiltersModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const update = (next: Partial<NewsFilterState>) => {
    onChange({ ...filters, ...next });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border px-4 sm:px-6 py-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-charcoal">
              फ़िल्टर
            </h2>
            <p className="text-xs sm:text-sm text-muted">
              समाचार को समय, लेखक, और रेंज से सीमित करें
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-muted hover:text-charcoal text-xl leading-none"
            aria-label="फ़िल्टर बंद करें"
          >
            ✕
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">
              तारीख फ़िल्टर
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {presetOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => update({ datePreset: option.value })}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    filters.datePreset === option.value
                      ? "border-newspaper-red bg-newspaper-red text-white"
                      : "border-border bg-cream text-charcoal hover:border-newspaper-red"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-sm font-semibold text-charcoal mb-2">
                लेखक का नाम
              </span>
              <input
                type="text"
                value={filters.authorQuery}
                onChange={(event) =>
                  update({ authorQuery: event.target.value })
                }
                placeholder="जैसे: राजेश शर्मा"
                className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-sm font-semibold text-charcoal mb-2">
                  शुरुआत
                </span>
                <input
                  type="date"
                  value={filters.customStartDate}
                  onChange={(event) =>
                    update({
                      datePreset: "custom",
                      customStartDate: event.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
                  disabled={filters.datePreset !== "custom"}
                />
              </label>
              <label className="block">
                <span className="block text-sm font-semibold text-charcoal mb-2">
                  अंत
                </span>
                <input
                  type="date"
                  value={filters.customEndDate}
                  onChange={(event) =>
                    update({
                      datePreset: "custom",
                      customEndDate: event.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
                  disabled={filters.datePreset !== "custom"}
                />
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center pt-2 border-t border-border">
            <button
              onClick={onReset}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
            >
              फ़िल्टर साफ़ करें
            </button>
            <button
              onClick={onClose}
              className="rounded-lg bg-newspaper-red px-4 py-2.5 text-sm font-semibold text-white hover:bg-newspaper-red-dark transition-colors"
            >
              लागू करें
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
