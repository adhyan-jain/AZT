import prisma from "@/utils/prisma";
import { clock } from "@/lib/clock";
import { allowedActions, permissionCatalog } from "@/policy";
import type { SessionInfo } from "./session";

export async function listSessions(session: SessionInfo) {
  const rows = await prisma.session.findMany({
    where: { userId: session.user.id, revokedAt: null, expiresAt: { gt: clock.now() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, expiresAt: true, userAgent: true },
  });
  return rows.map((row) => ({ ...row, current: row.id === session.id }));
}

export function permissionsFor(session: SessionInfo) {
  return { ...permissionCatalog(), allowedActions: allowedActions(session.actor) };
}
