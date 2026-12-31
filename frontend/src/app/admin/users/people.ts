import { formatDate } from "@/lib/issues";
import type { Id } from "@/types/api";

export const statuses = { INVITED: "निमंत्रित", ACTIVE: "सक्रिय", SUSPENDED: "निलंबित", DEACTIVATED: "निष्क्रिय" };
export const baseRoles = { ADMIN: "व्यवस्थापक", VIEWER: "पाठक" };
export const scopes = { GLOBAL: "सभी जगह", REGION: "क्षेत्र", COMMUNITY: "समुदाय", CATEGORY: "श्रेणी", EDITION: "अंक", CHANNEL: "माध्यम" };
export const effects = { ALLOW: "अनुमति", DENY: "रोक" };
export const conditions: Record<string, string> = {
  own: "केवल अपना काम",
  assigned: "केवल सौंपा गया काम",
  ownReturned: "केवल अपना ड्राफ़्ट या सुधार के लिए लौटा काम",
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
export type RoleInfo = { key: string; labelHi: string; grants: { permission: string; when?: string }[] };
export type Catalog = { roles: RoleInfo[]; permissions: { key: string; labelHi: string }[] };
export type Invitation = Scope & {
  id: Id;
  email: string;
  roleKey: string;
  createdAt: string;
  expiresAt: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
};

export const dateTime = (value: string) => formatDate(value, { dateStyle: "medium", timeStyle: "short" });
export const scopeLabel = ({ scopeType, scopeId }: Scope) => scopeId ? `${scopes[scopeType]} · ${scopeId}` : scopes[scopeType];
export const roleLabel = (catalog: Catalog, key: string | null) =>
  catalog.roles.find((role) => role.key === key)?.labelHi ?? "भूमिका";
export const permissionLabel = (catalog: Catalog, key: string | null) =>
  catalog.permissions.find((permission) => permission.key === key)?.labelHi ?? "अनुमति";
