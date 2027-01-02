"use client";

import { Checkbox as C, RadioGroup as R, Select as S, Switch as W } from "radix-ui";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export const controlClass =
  "w-full min-h-12 rounded-control border border-control bg-paper px-3 text-ui text-charcoal placeholder:text-muted disabled:bg-cream-dark aria-invalid:border-2 aria-invalid:border-newspaper-red";

type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean };

/** Label, help and error wiring. `children` receives the props the control needs. */
export function Field({
  label,
  help,
  error,
  children,
}: {
  label: string;
  help?: string;
  error?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const note = error || help;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-ui font-bold">
        {label}
      </label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && (
        <p id={`${id}-note`} className={cn("flex items-start gap-1.5 text-meta", error ? "text-newspaper-red" : "text-muted")}>
          {error && <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />}
          {note}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  const file =
    props.type === "file" &&
    "py-2 file:mr-3 file:cursor-pointer file:rounded-control file:border-0 file:bg-charcoal file:px-3 file:py-1 file:font-semibold file:text-white";
  return <input className={cn(controlClass, file, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(controlClass, "py-2", className)} {...props} />;
}

export function Select({
  options,
  placeholder = "Select",
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: S.SelectProps & Partial<ControlProps> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <S.Root {...props}>
      <S.Trigger
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        className={cn(controlClass, "flex items-center justify-between gap-2 text-left")}
      >
        <S.Value placeholder={placeholder} />
        <ChevronDown aria-hidden className="size-5 shrink-0" />
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-(--radix-select-content-available-height) w-(--radix-select-trigger-width) overflow-y-auto rounded-control border border-control bg-paper shadow-lg"
        >
          <S.Viewport>
            {options.map((o) => (
              <S.Item
                key={o.value}
                value={o.value}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 outline-none data-highlighted:bg-cream-dark"
              >
                <S.ItemText>{o.label}</S.ItemText>
                <S.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

export function Switch({ label, ...props }: W.SwitchProps & { label: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <W.Root {...props} className="relative h-6 w-11 shrink-0 rounded-full border border-border-dark bg-paper transition-colors data-[state=checked]:bg-charcoal">
        <W.Thumb className="block size-4 translate-x-1 rounded-full bg-charcoal transition-transform data-[state=checked]:translate-x-6 data-[state=checked]:bg-white" />
      </W.Root>
      <span>{label}</span>
    </label>
  );
}

export function Checkbox({ label, ...props }: C.CheckboxProps & { label: ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <C.Root
        id={id}
        className="flex size-6 shrink-0 items-center justify-center rounded-control border border-control bg-paper data-[state=checked]:border-newspaper-red data-[state=checked]:bg-newspaper-red"
        {...props}
      >
        <C.Indicator>
          <Check aria-hidden className="size-4 text-white" />
        </C.Indicator>
      </C.Root>
      <label htmlFor={id} className="flex min-h-11 min-w-11 items-center py-2">
        {label}
      </label>
    </div>
  );
}

export function RadioGroup({ options, ...props }: R.RadioGroupProps & { options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <R.Root {...props}>
      {options.map((o) => (
        <div key={o.value} className="flex min-h-11 items-center gap-3">
          <R.Item
            id={`${id}-${o.value}`}
            value={o.value}
            className="flex size-6 shrink-0 items-center justify-center rounded-full border border-control bg-paper data-[state=checked]:border-2 data-[state=checked]:border-newspaper-red"
          >
            <R.Indicator className="size-3 rounded-full bg-newspaper-red" />
          </R.Item>
          <label htmlFor={`${id}-${o.value}`} className="flex min-h-11 min-w-11 items-center py-2">
            {o.label}
          </label>
        </div>
      ))}
    </R.Root>
  );
}
