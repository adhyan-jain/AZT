import type { UserStatus } from "@/generated/prisma/client";

// Allowed next states for each user status.
export const USER_TRANSITIONS: Record<UserStatus, readonly UserStatus[]> = {
  INVITED: ["ACTIVE", "DEACTIVATED"],
  ACTIVE: ["SUSPENDED", "DEACTIVATED"],
  SUSPENDED: ["ACTIVE", "DEACTIVATED"],
  DEACTIVATED: ["ACTIVE"],
};

export const canTransition = (from: UserStatus, to: UserStatus) => USER_TRANSITIONS[from].includes(to);
