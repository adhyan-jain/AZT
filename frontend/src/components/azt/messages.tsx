import { CircleCheck, Info, Lock, TriangleAlert, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Nothing here yet. */
export function EmptyState({ title, text, children, icon, as: Title = "h2" }: { title: string; text?: string; children?: ReactNode; icon?: ReactNode; as?: "h1" | "h2" }) {
  return (
    <div className="flex flex-col items-center gap-3 border-t-2 border-charcoal px-4 py-10 text-center">
      {icon}
      <Title className="font-heading text-section">{title}</Title>
      {text && <p className="max-w-prose text-charcoal-light">{text}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

const tones = {
  error: { box: "bg-red-tint", ink: "text-newspaper-red-dark", icon: TriangleAlert },
  warning: { box: "bg-gold-tint", ink: "text-gold-ink", icon: TriangleAlert },
  info: { box: "bg-region-tint", ink: "text-region", icon: Info },
  success: { box: "bg-success-tint", ink: "text-success-ink", icon: CircleCheck },
  offline: { box: "bg-gold-tint", ink: "text-gold-ink", icon: WifiOff },
};

export function Notice({ tone, children, action }: { tone: keyof typeof tones; children: ReactNode; action?: ReactNode }) {
  const { box, ink, icon: Icon } = tones[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex flex-wrap items-center gap-3 rounded-control px-4 py-3", box)}>
      <Icon aria-hidden className={cn("size-5 shrink-0", ink)} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function NoAccess({ text, children }: { text?: string; children?: ReactNode }) {
  return (
    <EmptyState icon={<Lock aria-hidden className="size-8" />} title="यह पेज केवल अनुमति वाले लोग देख सकते हैं" text={text}>
      {children}
    </EmptyState>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-cream-dark", className)} />;
}

export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-4 py-4">
      <span className="sr-only">लोड हो रहा है…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-border pb-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}
