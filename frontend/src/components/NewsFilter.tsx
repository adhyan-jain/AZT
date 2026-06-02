"use client";

import { useState, useCallback } from "react";

interface NewsFilterProps {
  onMonthChange: (month: number) => void;
  onYearChange: (year: number) => void;
  onReset: () => void;
}

const months = [
  { value: 1, label: "जनवरी" },
  { value: 2, label: "फरवरी" },
  { value: 3, label: "मार्च" },
  { value: 4, label: "अप्रैल" },
  { value: 5, label: "मई" },
  { value: 6, label: "जून" },
  { value: 7, label: "जुलाई" },
  { value: 8, label: "अगस्त" },
  { value: 9, label: "सितंबर" },
  { value: 10, label: "अक्टूबर" },
  { value: 11, label: "नवंबर" },
  { value: 12, label: "दिसंबर" },
];

const years = [2026, 2025, 2024, 2023, 2022];

export default function NewsFilter({
  onMonthChange,
  onYearChange,
  onReset,
}: NewsFilterProps) {
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  const handleMonthChange = useCallback(
    (month: number) => {
      setSelectedMonth(month);
      onMonthChange(month);
    },
    [onMonthChange],
  );

  const handleYearChange = useCallback(
    (year: number) => {
      setSelectedYear(year);
      onYearChange(year);
    },
    [onYearChange],
  );

  const handleReset = useCallback(() => {
    setSelectedMonth(null);
    setSelectedYear(null);
    onReset();
  }, [onReset]);

  return (
    <div className="bg-white border border-border p-4 rounded">
      <h3 className="font-bold text-charcoal mb-4">फ़िल्टर</h3>

      <div className="space-y-4">
        {/* Month Filter */}
        <div>
          <label className="block text-sm font-medium text-charcoal mb-2">
            महीना
          </label>
          <select
            value={selectedMonth || ""}
            onChange={(e) => handleMonthChange(Number(e.target.value) || -1)}
            className="w-full px-3 py-2 border border-border rounded focus:outline-none focus:border-newspaper-red"
          >
            <option value="">सभी महीने</option>
            {months.map((month) => (
              <option key={month.value} value={month.value}>
                {month.label}
              </option>
            ))}
          </select>
        </div>

        {/* Year Filter */}
        <div>
          <label className="block text-sm font-medium text-charcoal mb-2">
            साल
          </label>
          <select
            value={selectedYear || ""}
            onChange={(e) => handleYearChange(Number(e.target.value) || -1)}
            className="w-full px-3 py-2 border border-border rounded focus:outline-none focus:border-newspaper-red"
          >
            <option value="">सभी साल</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>

        {/* Reset Button */}
        {(selectedMonth || selectedYear) && (
          <button
            onClick={handleReset}
            className="w-full px-3 py-2 bg-newspaper-red text-white rounded hover:bg-red-700 transition-colors text-sm font-medium"
          >
            फ़िल्टर साफ़ करें
          </button>
        )}
      </div>
    </div>
  );
}
