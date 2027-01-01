import { StatusChip, type Status } from "@/components/ui/chip";
import { states, type Kind, type State } from "@/lib/submissions";

export type Assignee = { id: number; name: string | null };
export type InboxRow = {
  id: number;
  reference: string;
  kind: Kind;
  state: State;
  title: string;
  assignedToId: number | null;
  assignedTo: { name: string | null } | null;
  createdAt: string;
  updatedAt: string;
};

const chips: Record<State, Status> = {
  RECEIVED: "draft", SCREENING: "check", ASSIGNED: "scheduled", VERIFYING: "review",
  NEEDS_DETAILS: "returned", CONVERTED: "approved", RESOLVED: "approved", DUPLICATE: "conflict",
  SPAM: "importFailed", REJECTED: "importFailed", WITHDRAWN: "withdrawn",
};

export const staffName = (user: Assignee) => user.name ?? `Member ${user.id}`;
export const rowAssignee = (row: InboxRow) => row.assignedToId
  ? staffName({ id: row.assignedToId, name: row.assignedTo?.name ?? null })
  : "Unassigned";

export function InboxState({ state }: { state: State }) {
  return <StatusChip status={chips[state]}>{states[state]}</StatusChip>;
}
