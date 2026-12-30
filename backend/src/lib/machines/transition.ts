import { ApiError } from "@/lib/errors";

export function assertTransition<S extends string>(table: Record<S, readonly S[]>, from: S, to: S) {
  if (!table[from].includes(to)) {
    throw new ApiError("ILLEGAL_TRANSITION", undefined, undefined, { from, to });
  }
}
