import prisma from "@/utils/prisma";

export const userFields = { id: true, email: true, name: true, role: true, status: true, createdAt: true, emailVerifiedAt: true } as const;

export function listUsers() {
  return prisma.user.findMany({ orderBy: { createdAt: "desc" }, select: userFields });
}
