"use client";

import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, controlClass } from "@/components/ui/fields";
import { formatDate } from "@/lib/issues";

export const presetLabels = {
  all: "All",
  lastMonth: "Last 1 month",
  last2Months: "Last 2 months",
  last3Months: "Last 3 months",
  lastYear: "Last 1 year",
  custom: "Custom dates",
};

export type NewsDatePreset = keyof typeof presetLabels;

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

const months = Array.from({ length: 12 }, (_, i) => formatDate(new Date(2000, i, 15), { month: "long" }));
const thisYear = new Date().getFullYear();
const years = Array.from({ length: 6 }, (_, i) => thisYear - i);

export default function NewsFiltersModal({
  open,
  filters,
  onClose,
  onChange,
  onReset,
}: {
  open: boolean;
  filters: NewsFilterState;
  onClose: () => void;
  onChange: (nextFilters: NewsFilterState) => void;
  onReset: () => void;
}) {
  const update = (next: Partial<NewsFilterState>) => onChange({ ...filters, ...next });
  const number = (v: string) => (v ? Number(v) : null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent title="Filter stories">
        <div className="flex flex-col gap-5">
          <div role="group" aria-label="Time period" className="flex flex-wrap gap-2">
            {(Object.keys(presetLabels) as NewsDatePreset[]).map((value) => (
              <FilterChip key={value} selected={filters.datePreset === value} onClick={() => update({ datePreset: value, month: null, year: null })}>
                {presetLabels[value]}
              </FilterChip>
            ))}
          </div>

          {filters.datePreset === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                {(p) => <Input {...p} type="date" value={filters.customStartDate} onChange={(e) => update({ customStartDate: e.target.value })} />}
              </Field>
              <Field label="To">
                {(p) => <Input {...p} type="date" value={filters.customEndDate} onChange={(e) => update({ customEndDate: e.target.value })} />}
              </Field>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Month">
              {(p) => (
                <select {...p} className={controlClass} value={filters.month ?? ""} onChange={(e) => update({ month: number(e.target.value) })}>
                  <option value="">All</option>
                  {months.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Year">
              {(p) => (
                <select {...p} className={controlClass} value={filters.year ?? ""} onChange={(e) => update({ year: number(e.target.value) })}>
                  <option value="">All</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <Field label="Author name">
            {(p) => <Input {...p} autoComplete="off" value={filters.authorQuery} onChange={(e) => update({ authorQuery: e.target.value })} />}
          </Field>

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={onReset}>
              Clear all
            </Button>
            <Button onClick={onClose}>Apply</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
