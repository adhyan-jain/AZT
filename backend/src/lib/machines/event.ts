import type { EventState } from "@/generated/prisma/client";

export const EVENT_TRANSITIONS: Record<EventState, readonly EventState[]> = {
  DRAFT: ["PUBLISHED"],
  PUBLISHED: ["POSTPONED", "CANCELLED", "COMPLETED"],
  POSTPONED: ["PUBLISHED", "CANCELLED"],
  CANCELLED: [],
  COMPLETED: [],
};
