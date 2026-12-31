import { Prisma } from "@/generated/prisma/client";
import { issueNotFound } from "@/modules/issues/model";
import prisma from "@/utils/prisma";

export const clearedPages = Prisma.sql`
  FROM "EditionPage" p
  JOIN "Edition" e ON e."liveFileId" = p."fileId" AND e.publication = 'LIVE'
  JOIN "EditionFile" f ON f.id = p."fileId" AND f."editionId" = e.id AND f.state = 'READY'
  WHERE f."publicBlockedAt" IS NULL AND p."publicText" IS NOT NULL AND p.state = 'READY'
`;

export async function issuePageText(slug: string, page: number) {
  const [row] = await prisma.$queryRaw<{ text: string; printLabel: string | null }[]>`
    SELECT p."publicText" AS text, p."printLabel" ${clearedPages}
    AND e.slug = ${slug} AND p."pageNumber" = ${page}`;
  if (!row) throw issueNotFound();
  return row;
}
