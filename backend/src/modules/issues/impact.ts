import type { Tx } from "@/lib/command";
import { publicStoryWhere } from "@/modules/stories/model";

export async function printImpact(db: Tx, fileIds: number[]) {
  if (!fileIds.length) return { pages: 0, clips: 0, searchPages: 0 };
  const ready = { fileId: { in: fileIds }, state: "READY" as const };
  const [pages, searchPages, links] = await Promise.all([
    db.editionPage.count({ where: ready }),
    db.editionPage.count({ where: { ...ready, publicText: { not: null } } }),
    db.articlePageLink.findMany({ where: { editionFileId: { in: fileIds }, verified: true, article: publicStoryWhere },
      select: { regions: true } }),
  ]);
  return { pages, searchPages, clips: links.reduce((n, link) => n + (Array.isArray(link.regions) ? link.regions.length : 0), 0) };
}
