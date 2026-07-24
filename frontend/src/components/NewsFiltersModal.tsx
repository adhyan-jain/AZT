"use client";

import { useEffect } from "react";
import FilterPanel from "./FilterPanel";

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
            <h2 className="text-lg sm:text-xl font-bold text-charcoal">Filter</h2>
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

        <div className="px-4 sm:px-6 py-5">
          <FilterPanel filters={filters} onChange={onChange} onReset={onReset} />
        </div>

        <div className="sticky bottom-0 bg-white border-t border-border px-4 sm:px-6 py-4">
          <button
            onClick={onClose}
            className="w-full rounded-lg bg-newspaper-red px-4 py-2.5 text-sm font-semibold text-white hover:bg-newspaper-red-dark transition-colors"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
