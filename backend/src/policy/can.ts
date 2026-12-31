import type { RoleGrant, ScopeType, UserStatus } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { ALL_PERMISSIONS, isPermission, Permission, PERMISSIONS } from "./permissions";
import { Condition, HUMAN_PERMISSIONS, isRoleKey, PresetGrant, ROLES } from "./roles";

export type Grant = Pick<
  RoleGrant,
  "roleKey" | "permission" | "scopeType" | "scopeId" | "effect" | "expiresAt" | "revokedAt"
>;

export interface UserActor {
  type: "user";
  id: number;
  role: "VIEWER" | "ADMIN";
  status: UserStatus;
  grants: Grant[];
  /** A second factor is still owed for this session. */
  mfaPending: boolean;
}

/** A queued job: limited to the permissions of its own task. */
export interface JobActor {
  type: "job";
  permissions: Permission[];
}

export type Actor = UserActor | JobActor | { type: "anonymous" };

export interface Resource {
  ownerId?: number;
  assigneeIds?: number[];
  authorIds?: number[];
  state?: string;
  editionId?: number | string;
  regionIds?: (number | string)[];
  communityIds?: (number | string)[];
  categoryIds?: (number | string)[];
  channelId?: number | string;
}

export interface Decision {
  allowed: boolean;
  reason: string;
  reasonHi: string;
}

const decision = (allowed: boolean, reason: string, reasonHi: string): Decision => ({ allowed, reason, reasonHi });

const DENY = {
  unknown: decision(false, "Unknown permission", "अज्ञात अनुमति"),
  signedOut: decision(false, "Sign in required", "साइन इन करना ज़रूरी है"),
  inactive: decision(false, "Account is not active", "खाता सक्रिय नहीं है"),
  mfa: decision(false, "Two-step verification required", "दो-चरणीय सत्यापन ज़रूरी है"),
  explicit: decision(false, "Explicitly denied for this account", "इस खाते के लिए स्पष्ट रूप से मना है"),
  noGrant: decision(false, "No role grants this here", "यहाँ किसी भूमिका से यह अनुमति नहीं मिलती"),
  job: decision(false, "Outside this job's task", "यह इस कार्य के दायरे से बाहर है"),
};

const allow = (role: string, roleHi: string) =>
  decision(true, `Allowed by the ${role} role`, `${roleHi} भूमिका से अनुमति है`);

const RETURNED_STATES = ["DRAFT", "CHANGES_REQUESTED"];

function meets(when: Condition | undefined, userId: number, resource: Resource | undefined): boolean {
  if (!when) return true;
  if (!resource) return false;
  if (when === "assigned") return !!resource.assigneeIds?.includes(userId);
  if (when === "assignedReturned") return !!resource.authorIds?.includes(userId) && !!resource.state && RETURNED_STATES.includes(resource.state);
  const own = resource.ownerId === userId;
  return when === "own" ? own : own && !!resource.state && RETURNED_STATES.includes(resource.state);
}

function inScope(scopeType: ScopeType, scopeId: string | null, resource: Resource | undefined): boolean {
  if (scopeType === "GLOBAL") return true;
  if (!resource || scopeId === null) return false;
  const values = {
    EDITION: [resource.editionId],
    REGION: resource.regionIds,
    COMMUNITY: resource.communityIds,
    CATEGORY: resource.categoryIds,
    CHANNEL: [resource.channelId],
  }[scopeType];
  return !!values?.some((value) => value !== undefined && String(value) === scopeId);
}

export const isLive = (g: Grant, now: Date) => !g.revokedAt && (!g.expiresAt || g.expiresAt > now);

// What one grant covers: a single permission, or a preset's list.
export function grantedBy(g: Grant): readonly PresetGrant[] {
  if (g.permission) return isPermission(g.permission) && HUMAN_PERMISSIONS.includes(g.permission) ? [{ permission: g.permission }] : [];
  // admin and website_job are never obtained through a grant row.
  if (!g.roleKey || !isRoleKey(g.roleKey) || g.roleKey === "admin" || g.roleKey === "website_job") return [];
  return ROLES[g.roleKey].grants;
}

export function isStaff(actor: Pick<UserActor, "role" | "status" | "grants">, now = clock.now()) {
  return actor.status === "ACTIVE" && (actor.role === "ADMIN" || actor.grants.some(
    (grant) => grant.effect === "ALLOW" && isLive(grant, now)
      && grantedBy(grant).some(({ permission }) => permission !== "ops.manage" && permission !== "feed.manage" && !ROLES.viewer.grants.some((right) => right.permission === permission)),
  ));
}

export function sessionAccess(actor: UserActor) {
  const now = clock.now();
  const staff = isStaff(actor, now);
  if (actor.mfaPending) return { staff, permissions: [] };
  if (actor.role === "ADMIN") return { staff, permissions: HUMAN_PERMISSIONS };
  const live = actor.grants.filter((grant) => isLive(grant, now));
  const denied = (permission: Permission, scope: Pick<Grant, "scopeType" | "scopeId">) =>
    live.some((grant) => grant.effect === "DENY"
      && (grant.scopeType === "GLOBAL" || (grant.scopeType === scope.scopeType && grant.scopeId === scope.scopeId))
      && grantedBy(grant).some((right) => right.permission === permission));
  const permissions = new Set(ROLES.viewer.grants.filter(({ permission }) =>
    !denied(permission, { scopeType: "GLOBAL", scopeId: null })).map(({ permission }) => permission));
  for (const grant of live.filter((row) => row.effect === "ALLOW")) {
    for (const { permission } of grantedBy(grant)) if (permission !== "ops.manage" && permission !== "feed.manage" && !denied(permission, grant)) permissions.add(permission);
  }
  return { staff, permissions: ALL_PERMISSIONS.filter((permission) => permissions.has(permission)) };
}

export function can(actor: Actor, permission: Permission, resource?: Resource): Decision {
  if (!isPermission(permission)) return DENY.unknown;

  if (actor.type === "job") {
    const inPreset = ROLES.website_job.grants.some((g) => g.permission === permission);
    return inPreset && actor.permissions.includes(permission)
      ? allow(ROLES.website_job.label, ROLES.website_job.labelHi)
      : DENY.job;
  }

  const base = actor.type === "user" && actor.status === "ACTIVE" ? ROLES.viewer : ROLES.public;
  const userId = actor.type === "user" ? actor.id : NaN;
  const fromBase = base.grants.some((g) => g.permission === permission && meets(g.when, userId, resource));

  if (actor.type === "anonymous") return fromBase ? allow(base.label, base.labelHi) : DENY.signedOut;
  if (actor.status !== "ACTIVE") return fromBase ? allow(base.label, base.labelHi) : DENY.inactive;

  // Anything beyond a reader's own rights waits for the second factor.
  const readerRight = ROLES.viewer.grants.some((g) => g.permission === permission);
  if (actor.mfaPending && !readerRight) return DENY.mfa;

  // ADMIN ignores denies. Integrity checks live in the commands, not here.
  if (actor.role === "ADMIN") return allow(ROLES.admin.label, ROLES.admin.labelHi);

  if (permission === "ops.manage" || permission === "feed.manage") return DENY.noGrant;

  const live = actor.grants.filter((g) => isLive(g, clock.now()));
  const denied = live.some(
    (g) =>
      g.effect === "DENY" &&
      inScope(g.scopeType, g.scopeId, resource) &&
      grantedBy(g).some((p) => p.permission === permission),
  );
  if (denied) return DENY.explicit;
  if (fromBase) return allow(base.label, base.labelHi);

  // Scope and condition stay paired with the grant that carries the permission.
  const source = live.find(
    (g) =>
      g.effect === "ALLOW" &&
      inScope(g.scopeType, g.scopeId, resource) &&
      grantedBy(g).some((p) => p.permission === permission && meets(p.when, userId, resource)),
  );
  if (!source) return DENY.noGrant;
  if (source.roleKey && isRoleKey(source.roleKey)) {
    return allow(ROLES[source.roleKey].label, ROLES[source.roleKey].labelHi);
  }
  return allow("custom", "विशेष");
}

export function allowedActions(actor: Actor, resource?: Resource) {
  return ALL_PERMISSIONS.map((action) => ({ action, ...can(actor, action, resource) }));
}

export function permissionCatalog() {
  return {
    permissions: ALL_PERMISSIONS.map((key) => ({ key, label: PERMISSIONS[key][0], labelHi: PERMISSIONS[key][1] })),
    roles: Object.entries(ROLES).map(([key, role]) => ({ key, ...role })),
  };
}
