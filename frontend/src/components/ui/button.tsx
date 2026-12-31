import { Slot } from "radix-ui";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-control px-4 text-ui font-semibold transition-colors disabled:cursor-not-allowed disabled:border-transparent disabled:bg-cream-dark disabled:text-muted";

const variants = {
  primary: "bg-newspaper-red text-white hover:bg-newspaper-red-dark active:bg-newspaper-red-dark",
  secondary: "border border-control bg-paper text-charcoal hover:bg-cream-dark",
  dark: "bg-charcoal text-white hover:bg-charcoal-light",
  danger: "border border-newspaper-red bg-paper text-newspaper-red hover:bg-red-tint",
  text: "text-newspaper-red hover:bg-red-tint",
  link: "px-0! text-newspaper-red underline underline-offset-4 hover:text-newspaper-red-dark",
};

export type ButtonVariant = keyof typeof variants;

export function buttonClass(variant: ButtonVariant = "primary", className?: string) {
  return cn(base, variants[variant], className);
}

export function Button({
  variant = "primary",
  asChild,
  busy,
  className,
  children,
  disabled,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; asChild?: boolean; busy?: boolean }) {
  if (asChild) {
    return (
      <Slot.Root className={buttonClass(variant, className)} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type="button"
      className={buttonClass(variant, className)}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      {...props}
      onClick={busy ? (e) => e.preventDefault() : props.onClick}
    >
      {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
      {children}
    </button>
  );
}
