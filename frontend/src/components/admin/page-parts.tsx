"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { EmptyState, LoadingState, Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { cn } from "@/lib/cn";

export { EmptyState, LoadingState, NoAccess, Notice } from "@/components/azt/messages";

export function PageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-charcoal pb-3">
      <div>
        <h1 className="font-heading text-section md:text-[1.75rem] md:leading-[1.45]">{title}</h1>
        {text && <p className="text-meta text-muted">{text}</p>}
      </div>
      {children && <div className="flex w-full flex-wrap gap-2 sm:w-auto">{children}</div>}
    </div>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function OfflineState() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div className="mb-4">
      <Notice tone="offline">इंटरनेट बंद है। जुड़ने पर दोबारा कोशिश करें, बदलाव अभी सहेजे नहीं जाएँगे।</Notice>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <LoadError message={message} onRetry={onRetry} />;
}

export type Column<T> = {
  label: string;
  cell: (row: T) => ReactNode;
  /** Shown without a "label :" prefix on phones. */
  plain?: boolean;
  /** Shares a line with its neighbours on phones. */
  inline?: boolean;
  className?: string;
};

/** A table on wide screens, one card per row on phones. */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  state,
  empty,
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  state?: "loading" | "ready";
  empty?: { title: string; text?: string; action?: ReactNode };
}) {
  if (state === "loading") return <LoadingState />;
  if (!rows.length) {
    return (
      <EmptyState title={empty?.title ?? "यहाँ कुछ नहीं है"} text={empty?.text}>
        {empty?.action}
      </EmptyState>
    );
  }
  return (
    <table className="block w-full text-left lg:table lg:bg-paper">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only lg:not-sr-only lg:table-header-group">
        <tr className="bg-cream-dark">
          {columns.map((c) => (
            <th key={c.label} scope="col" className="px-3 py-2 text-meta font-semibold">
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="block lg:table-row-group">
        {rows.map((row) => (
          <tr key={rowKey(row)} className="mb-3 flex flex-wrap items-center gap-x-3 border border-border-dark bg-paper p-3 lg:table-row lg:border-0 lg:border-b lg:p-0">
            {columns.map((c) => (
              <td key={c.label} className={cn("block py-0.5", !c.inline && "basis-full", "lg:table-cell lg:px-3 lg:py-3 lg:align-middle", c.className)}>
                {!c.plain && <span className="text-muted lg:hidden">{c.label} : </span>}
                {c.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
