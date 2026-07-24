"use client";

import { useState, useCallback } from "react";

interface SearchBarProps {
  onSearch: (query: string) => void;
  onFilterClick?: () => void;
  placeholder?: string;
  filterButtonClassName?: string;
}

export default function SearchBar({
  onSearch,
  onFilterClick,
  placeholder = "Search news...",
  filterButtonClassName = "",
}: SearchBarProps) {
  const [query, setQuery] = useState("");

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setQuery(value);
      onSearch(value);
    },
    [onSearch],
  );

  return (
    <div className="flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1 min-w-0">
        <input
          type="text"
          value={query}
          onChange={handleChange}
          placeholder={placeholder}
          className="w-full px-4 py-3 pr-10 border border-border rounded-lg focus:outline-none focus:border-newspaper-red focus:ring-1 focus:ring-newspaper-red bg-white text-sm sm:text-base"
        />
        {query && (
          <button
            onClick={() => {
              setQuery("");
              onSearch("");
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-charcoal"
            aria-label="Clear search"
          >
            ✕
          </button>
        )}
      </div>

      {onFilterClick && (
        <button
          onClick={onFilterClick}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-charcoal bg-charcoal px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-newspaper-red whitespace-nowrap ${filterButtonClassName}`}
        >
          <span aria-hidden="true">⚙</span>
          Filter
        </button>
      )}
    </div>
  );
}
