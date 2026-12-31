import type { EntryState } from "@/generated/prisma/client";

export const ENTRY_TRANSITIONS: Record<EntryState, readonly EntryState[]> = {
  PENDING: ["ACCEPTED", "WAITLISTED", "DECLINED", "WITHDRAWN"],
  ACCEPTED: ["DECLINED", "ATTENDED", "WITHDRAWN"],
  WAITLISTED: ["ACCEPTED", "DECLINED", "WITHDRAWN"],
  DECLINED: [],
  ATTENDED: ["WITHDRAWN"],
  WITHDRAWN: [],
};
