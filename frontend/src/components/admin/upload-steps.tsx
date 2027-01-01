import { Check, LoaderCircle } from "lucide-react";

export type UploadState = { step: number; percent: number };

/** Numbered upload progress (drawing 3/04). `state.step` is the one running now. */
export default function UploadSteps({ steps, state }: { steps: string[]; state: UploadState }) {
  return (
    <ol role="status" className="border border-border bg-paper px-4">
      {steps.map((label, i) => (
        <li key={label} className="flex items-center gap-3 border-b border-border py-3 last:border-0">
          <span className="flex size-7 shrink-0 items-center justify-center bg-region text-meta font-bold text-white">{i + 1}</span>
          <span className="flex-1 font-semibold">{label}</span>
          {i < state.step ? (
            <span className="inline-flex items-center gap-1 text-meta font-semibold text-success-ink">
              <Check aria-hidden className="size-4" /> Complete
            </span>
          ) : i === state.step ? (
            <span className="inline-flex items-center gap-1 text-meta font-semibold text-region">
              <LoaderCircle aria-hidden className="size-4 animate-spin" />
              {state.percent > 0 && state.percent < 100 ? `${state.percent}%` : "In progress"}
            </span>
          ) : (
            <span className="text-meta text-muted">Pending</span>
          )}
        </li>
      ))}
    </ol>
  );
}
