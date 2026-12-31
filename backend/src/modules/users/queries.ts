import prisma from "@/utils/prisma";
import { assertCan } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { GRANTABLE_ROLES, permissionCatalog, UserActor } from "@/policy";
import { idParam } from "@/modules/auth/schemas";
import type { Invitation } from "@/generated/prisma/client";

export const userFields = { id: true, email: true, name: true, role: true, status: true, createdAt: true, emailVerifiedAt: true } as const;

export const grantFields = {
  id: true, roleKey: true, permission: true, scopeType: true, scopeId: true, effect: true, reason: true, expiresAt: true,
} as const;

export async function listUsers(actor: UserActor) {
  assertCan(actor, "user.manage");
  const now = clock.now();
  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      ...userFields,
      totp: { select: { confirmedAt: true } },
      grants: {
        where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        select: grantFields,
        orderBy: { id: "asc" },
      },
    },
  });
  return users.map(({ emailVerifiedAt, totp, ...user }) => ({
    ...user, emailVerified: !!emailVerifiedAt, mfaEnrolled: !!totp?.confirmedAt,
  }));
}

export function listRoles(actor: UserActor) {
  assertCan(actor, "role.manage");
  const { permissions, roles } = permissionCatalog();
  return { permissions, roles: roles.filter(({ key }) => GRANTABLE_ROLES.some((role) => key === role)) };
}

export function invitationStatus(invitation: Pick<Invitation, "acceptedAt" | "revokedAt" | "expiresAt">, now: Date) {
  if (invitation.acceptedAt) return "ACCEPTED";
  if (invitation.revokedAt) return "REVOKED";
  return invitation.expiresAt <= now ? "EXPIRED" : "PENDING";
}

export async function listInvitations(actor: UserActor) {
  assertCan(actor, "user.manage");
  const now = clock.now();
  const invitations = await prisma.invitation.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, email: true, roleKey: true, scopeType: true, scopeId: true, createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true },
  });
  return invitations.map(({ acceptedAt, revokedAt, ...row }) => ({ ...row, status: invitationStatus({ ...row, acceptedAt, revokedAt }, now) }));
}

export async function accessHistory(actor: UserActor, userId: number, cursor: unknown) {
  assertCan(actor, "user.manage");
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!target || (actor.role !== "ADMIN" && target.role === "ADMIN")) throw new ApiError("NOT_FOUND");
  const where = { resourceType: "User", resourceId: String(userId) };
  const cursorId = cursor === undefined || cursor === "" ? undefined : idParam.parse(cursor);
  if (cursorId && !(await prisma.auditEvent.findFirst({ where: { ...where, id: cursorId }, select: { id: true } }))) {
    throw new ApiError("NOT_FOUND");
  }
  const events = await prisma.auditEvent.findMany({
    where,
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: 51,
    ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    select: { id: true, occurredAt: true, action: true, actorId: true, reason: true, diff: true },
  });
  const page = events.slice(0, 50);
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(page.flatMap(({ actorId }) => actorId === null ? [] : [actorId]))] } },
    select: { id: true, email: true },
  });
  const emails = new Map(users.map(({ id, email }) => [id, email]));
  return {
    data: page.map(({ actorId, ...event }) => ({ ...event, actorEmail: actorId === null ? null : emails.get(actorId) ?? null })),
    nextCursor: events.length > 50 ? String(page[49].id) : null,
  };
}
