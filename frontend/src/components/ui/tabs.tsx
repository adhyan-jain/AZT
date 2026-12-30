"use client";

import { Tabs as T } from "radix-ui";
import { cn } from "@/lib/cn";

export const Tabs = T.Root;
export const TabsContent = T.Content;

export function TabsList({ className, ...props }: T.TabsListProps) {
  return <T.List className={cn("flex gap-1 overflow-x-auto border-b border-border-dark", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: T.TabsTriggerProps) {
  return (
    <T.Trigger
      className={cn(
        "min-h-11 shrink-0 border-b-3 border-transparent px-3 text-ui font-semibold text-charcoal-light data-[state=active]:border-newspaper-red data-[state=active]:text-charcoal",
        className,
      )}
      {...props}
    />
  );
}
