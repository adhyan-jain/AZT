"use client";

import { DropdownMenu as M } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ className, container, ...props }: M.DropdownMenuContentProps & { container?: HTMLElement }) {
  return (
    <M.Portal container={container}>
      <M.Content
        align="start"
        className={cn("z-50 min-w-56 rounded-control border border-border-dark bg-paper py-1 text-charcoal shadow-lg", className)}
        {...props}
      />
    </M.Portal>
  );
}

export function MenuItem({ className, ...props }: ComponentProps<typeof M.Item>) {
  return (
    <M.Item
      className={cn("flex min-h-11 cursor-pointer items-center gap-2 px-4 outline-none data-highlighted:bg-cream-dark", className)}
      {...props}
    />
  );
}
