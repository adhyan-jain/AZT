"use client";

import { useEffect } from "react";
import { mockRegions, mockCommunities, mockCategories } from "@/lib/mock-data";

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
  month: number | null;
  year: number | null;
  regionIds: string[];
  communityIds: string[];
  categoryIds: string[];
}

interface NewsFiltersModalProps {
  open: boolean;
  filters: NewsFilterState;
  onClose: () => void;
  onChange: (nextFilters: NewsFilterState) => void;
  onReset: () => void;
}

const presetOptions: Array<{ value: NewsDatePreset; label: string }> = [
  { value: "all", label: "All" },
  { value: "lastMonth", label: "Last 1 month" },
  { value: "last2Months", label: "Last 2 months" },
  { value: "last3Months", label: "Last 3 months" },
  { value: "lastYear", label: "Last 1 year" },
  { value: "custom", label: "Custom range" },
];

const months = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

const years = [2027, 2026, 2025, 2024, 2023, 2022];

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

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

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
              Filter
            </h2>
            <p className="text-xs sm:text-sm text-muted">
              Narrow down news by time, area, community, category, and author
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-muted hover:text-charcoal text-xl leading-none"
            aria-label="Close filter"
          >
            ✕
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">
              Date filter
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {presetOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => update({ datePreset: option.value, month: null, year: null })}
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
                Author name
              </span>
              <input
                type="text"
                value={filters.authorQuery}
                onChange={(event) =>
                  update({ authorQuery: event.target.value })
                }
                placeholder="e.g. Rajesh Sharma"
                className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-sm font-semibold text-charcoal mb-2">
                  Start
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
                  End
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

          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">
              Month &amp; year
            </h3>
            <p className="text-xs text-muted mb-2">
              Pick a specific month and year (e.g. June 2025) — overrides the
              date presets above.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={filters.month ?? ""}
                onChange={(event) =>
                  update({
                    month: event.target.value ? Number(event.target.value) : null,
                  })
                }
                className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
              >
                <option value="">All months</option>
                {months.map((month) => (
                  <option key={month.value} value={month.value}>
                    {month.label}
                  </option>
                ))}
              </select>
              <select
                value={filters.year ?? ""}
                onChange={(event) =>
                  update({
                    year: event.target.value ? Number(event.target.value) : null,
                  })
                }
                className="w-full rounded-lg border border-border px-3 py-2.5 focus:outline-none focus:border-newspaper-red"
              >
                <option value="">All years</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">Area</h3>
            <div className="flex flex-wrap gap-2">
              {mockRegions.map((region) => (
                <button
                  key={region.id}
                  onClick={() =>
                    update({ regionIds: toggleId(filters.regionIds, region.id) })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                    filters.regionIds.includes(region.id)
                      ? "border-charcoal bg-charcoal text-white"
                      : "border-border bg-cream text-charcoal hover:border-charcoal"
                  }`}
                >
                  {region.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">
              Community
            </h3>
            <div className="flex flex-wrap gap-2">
              {mockCommunities.map((community) => (
                <button
                  key={community.id}
                  onClick={() =>
                    update({
                      communityIds: toggleId(filters.communityIds, community.id),
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                    filters.communityIds.includes(community.id)
                      ? "border-gold bg-gold text-white"
                      : "border-border bg-cream text-charcoal hover:border-gold"
                  }`}
                >
                  {community.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-charcoal mb-3">
              Category
            </h3>
            <div className="flex flex-wrap gap-2">
              {mockCategories.map((category) => (
                <button
                  key={category.id}
                  onClick={() =>
                    update({
                      categoryIds: toggleId(filters.categoryIds, category.id),
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                    filters.categoryIds.includes(category.id)
                      ? "border-newspaper-red bg-newspaper-red text-white"
                      : "border-border bg-cream text-charcoal hover:border-newspaper-red"
                  }`}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center pt-2 border-t border-border">
            <button
              onClick={onReset}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
            >
              Clear filters
            </button>
            <button
              onClick={onClose}
              className="rounded-lg bg-newspaper-red px-4 py-2.5 text-sm font-semibold text-white hover:bg-newspaper-red-dark transition-colors"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
