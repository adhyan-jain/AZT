import type { SubmissionState } from "@/generated/prisma/client";

export const SUBMISSION_TRANSITIONS: Record<SubmissionState, readonly SubmissionState[]> = {
  RECEIVED: ["SCREENING", "DUPLICATE", "SPAM", "WITHDRAWN"],
  SCREENING: ["ASSIGNED", "NEEDS_DETAILS", "DUPLICATE", "SPAM", "REJECTED", "WITHDRAWN"],
  ASSIGNED: ["VERIFYING", "NEEDS_DETAILS", "DUPLICATE", "SPAM", "REJECTED", "WITHDRAWN"],
  VERIFYING: ["NEEDS_DETAILS", "CONVERTED", "RESOLVED", "DUPLICATE", "SPAM", "REJECTED", "WITHDRAWN"],
  NEEDS_DETAILS: ["SCREENING", "ASSIGNED", "VERIFYING", "DUPLICATE", "SPAM", "REJECTED", "WITHDRAWN"],
  CONVERTED: ["SCREENING"],
  RESOLVED: ["SCREENING"],
  DUPLICATE: ["SCREENING"],
  SPAM: ["SCREENING"],
  REJECTED: ["SCREENING"],
  WITHDRAWN: ["SCREENING"],
};

export const CLOSED_SUBMISSIONS: readonly SubmissionState[] = [
  "CONVERTED", "RESOLVED", "DUPLICATE", "SPAM", "REJECTED", "WITHDRAWN",
];

export const SUBMISSION_LABELS: Record<SubmissionState, string> = {
  RECEIVED: "मिल गया",
  SCREENING: "शुरुआती जाँच",
  ASSIGNED: "सौंप दिया",
  VERIFYING: "पुष्टि चल रही है",
  NEEDS_DETAILS: "और जानकारी चाहिए",
  CONVERTED: "मसौदा बन गया",
  RESOLVED: "निपट गया",
  DUPLICATE: "दोबारा भेजा गया",
  SPAM: "स्पैम",
  REJECTED: "नामंज़ूर",
  WITHDRAWN: "वापस लिया",
};
