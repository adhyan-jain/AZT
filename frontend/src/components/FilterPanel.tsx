"use client";

import type { NewsDatePreset, NewsFilterState } from "./NewsFiltersModal";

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

interface FilterPanelProps {
  filters: NewsFilterState;
  onChange: (nextFilters: NewsFilterState) => void;
  onReset: () => void;
  compact?: boolean;
}

export default function FilterPanel({
  filters,
  onChange,
  onReset,
  compact,
}: FilterPanelProps) {
  const update = (next: Partial<NewsFilterState>) => {
    onChange({ ...filters, ...next });
  };

  const sectionGap = compact ? "space-y-5" : "space-y-6";

  return (
    <div className={sectionGap}>
      <div>
        <h3 className="text-sm font-semibold text-charcoal mb-3">Date filter</h3>
        <div className="grid grid-cols-2 gap-2">
          {presetOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => update({ datePreset: option.value, month: null, year: null })}
              className={`rounded-lg border px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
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

      {filters.datePreset === "custom" && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-semibold text-charcoal mb-1.5">Start</span>
            <input
              type="date"
              value={filters.customStartDate}
              onChange={(event) => update({ customStartDate: event.target.value })}
              className="w-full rounded-lg border border-border px-2.5 py-2 text-sm focus:outline-none focus:border-newspaper-red"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-charcoal mb-1.5">End</span>
            <input
              type="date"
              value={filters.customEndDate}
              onChange={(event) => update({ customEndDate: event.target.value })}
              className="w-full rounded-lg border border-border px-2.5 py-2 text-sm focus:outline-none focus:border-newspaper-red"
            />
          </label>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold text-charcoal mb-3">Month &amp; year</h3>
        <div className="grid grid-cols-2 gap-3">
          <select
            value={filters.month ?? ""}
            onChange={(event) =>
              update({ month: event.target.value ? Number(event.target.value) : null })
            }
            className="w-full rounded-lg border border-border px-2.5 py-2 text-sm focus:outline-none focus:border-newspaper-red"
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
              update({ year: event.target.value ? Number(event.target.value) : null })
            }
            className="w-full rounded-lg border border-border px-2.5 py-2 text-sm focus:outline-none focus:border-newspaper-red"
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
        <label className="block">
          <span className="block text-sm font-semibold text-charcoal mb-2">Author name</span>
          <input
            type="text"
            value={filters.authorQuery}
            onChange={(event) => update({ authorQuery: event.target.value })}
            placeholder="e.g. Rajesh Sharma"
            className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:outline-none focus:border-newspaper-red"
          />
        </label>
      </div>

      <button
        onClick={onReset}
        className="w-full rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-charcoal hover:border-newspaper-red hover:text-newspaper-red transition-colors"
      >
        Clear filters
      </button>
    </div>
  );
}
