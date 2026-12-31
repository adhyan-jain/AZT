"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  side,
  children,
  onCloseAutoFocus,
  closeDisabled,
}: {
  title: string;
  description?: string;
  /** "full" covers the screen, used by the site menu. */
  side?: "center" | "full";
  children: ReactNode;
  closeDisabled?: boolean;
  onCloseAutoFocus?: ComponentProps<typeof D.Content>["onCloseAutoFocus"];
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-black/60" />
      <D.Content
        onCloseAutoFocus={onCloseAutoFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "fixed z-50 overflow-y-auto overscroll-contain bg-cream",
          side === "full"
            ? "inset-0"
            : "top-1/2 left-1/2 max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-control",
        )}
      >
        <div className={side === "full" ? "page-wrap py-4" : "p-6"}>
          <div className="mb-4 flex items-center justify-between gap-4 border-b-2 border-charcoal pb-2">
            <D.Title className="font-heading text-section">{title}</D.Title>
            <D.Close disabled={closeDisabled} aria-label="बंद करें" className="flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-cream-dark">
              <X aria-hidden />
            </D.Close>
          </div>
          {description && <D.Description className="mb-4">{description}</D.Description>}
          {children}
        </div>
      </D.Content>
    </D.Portal>
  );
}
