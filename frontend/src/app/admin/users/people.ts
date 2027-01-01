import { formatDateTime } from "@/lib/issues";
import type { Id } from "@/types/api";

export const statuses = { INVITED: "Invited", ACTIVE: "Active", SUSPENDED: "Suspended", DEACTIVATED: "Deactivated" };
export const baseRoles = { ADMIN: "Admin", VIEWER: "Reader" };
export const scopes = { GLOBAL: "Everywhere", REGION: "Region", COMMUNITY: "Community", CATEGORY: "Category", EDITION: "Issue", CHANNEL: "Channel" };
export const effects = { ALLOW: "Permission", DENY: "Block" };
export const conditions: Record<string, string> = {
  own: "Own work only",
  assigned: "Assigned work only",
  ownReturned: "Own drafts or returned work only",
};

export type Status = keyof typeof statuses;
export type Scope = { scopeType: keyof typeof scopes; scopeId: string | null };
export type Grant = Scope & {
  id: Id;
  roleKey: string | null;
  permission: string | null;
  effect: keyof typeof effects;
  reason: string | null;
  expiresAt: string | null;
};
export type Person = {
  id: Id;
  email: string;
  name: string | null;
  role: keyof typeof baseRoles;
  status: Status;
  createdAt: string;
  emailVerified: boolean;
  mfaEnrolled: boolean;
  grants: Grant[];
};
export type RoleInfo = { key: string; label: string; grants: { permission: string; when?: string }[] };
export type Catalog = { roles: RoleInfo[]; permissions: { key: string; label: string }[] };
export type Invitation = Scope & {
  id: Id;
  email: string;
  roleKey: string;
  createdAt: string;
  expiresAt: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
};

export const dateTime = (value: string) => formatDateTime(value);
export const scopeLabel = ({ scopeType, scopeId }: Scope) => scopeId ? `${scopes[scopeType]}: ${scopeId}` : scopes[scopeType];
export const roleLabel = (catalog: Catalog, key: string | null) =>
  catalog.roles.find((role) => role.key === key)?.label ?? "Role";
export const permissionLabel = (catalog: Catalog, key: string | null) =>
  catalog.permissions.find((permission) => permission.key === key)?.label ?? "Permission";
