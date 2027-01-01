import { Check, Clock, Eye, LoaderCircle, PencilLine, TriangleAlert, Undo2, Users } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const statuses = {
  draft: { label: "Draft", icon: PencilLine, tone: "bg-cream-dark text-charcoal" },
  review: { label: "In review", icon: Eye, tone: "bg-gold-tint text-gold-ink" },
  returned: { label: "Returned", icon: Undo2, tone: "bg-red-tint text-newspaper-red-dark" },
  scheduled: { label: "Scheduled", icon: Clock, tone: "bg-region-tint text-region" },
  published: { label: "Published", icon: Check, tone: "bg-success-tint text-success-ink" },
  importFailed: { label: "Import failed", icon: TriangleAlert, tone: "bg-red-tint text-newspaper-red-dark" },
  conflict: { label: "Conflict", icon: Users, tone: "bg-red-tint text-newspaper-red-dark" },
  processing: { label: "Processing", icon: LoaderCircle, tone: "bg-region-tint text-region" },
  approved: { label: "Approved", icon: Check, tone: "bg-region-tint text-region" },
  withdrawn: { label: "Withdrawn", icon: Undo2, tone: "bg-red-tint text-newspaper-red-dark" },
  check: { label: "Needs check", icon: TriangleAlert, tone: "bg-gold-tint text-gold-ink" },
};

export type Status = keyof typeof statuses;

export function StatusChip({ status, children }: { status: Status; children?: ReactNode }) {
  const { label, icon: Icon, tone } = statuses[status];
  return (
    <span className={cn("inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-control px-2 text-meta font-semibold", tone)}>
      <Icon aria-hidden className={cn("size-4", status === "processing" && "animate-spin")} />
      {children ?? label}
    </span>
  );
}

export function FilterChip({
  selected,
  count,
  children,
  className,
  ...props
}: ComponentProps<"button"> & { selected?: boolean; count?: number }) {
  return (
    <button
      type="button"
      aria-pressed={!!selected}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-control border px-4 py-1 text-left text-ui",
        selected ? "border-charcoal bg-charcoal font-bold text-white" : "border-control bg-paper hover:bg-cream-dark",
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined && <span className="tabular-nums">{count}</span>}
    </button>
  );
}
