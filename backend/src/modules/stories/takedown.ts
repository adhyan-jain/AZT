import type { Tx } from "@/lib/command";
import { printImpact } from "@/modules/issues/impact";
import type { Locked } from "./model";

type Story = Pick<Locked, "id" | "editionId" | "pdfPageNumber">;
const legacy = (story: Story) => story.editionId && story.pdfPageNumber && story.pdfPageNumber > 0
  ? { id: story.editionId, liveFileId: null, pdfUrl: { not: null } }
  : { id: -1 };

export async function takedownImpact(tx: Tx, story: Story) {
  const [links, oldCopies] = await Promise.all([
    tx.articlePageLink.findMany({ where: { articleId: story.id }, select: {
      editionFileId: true, editionFile: { select: {
        publicBlockedAt: true, edition: { select: { publication: true, liveFileId: true } },
      } },
    } }),
    tx.edition.count({ where: { ...legacy(story), publication: "LIVE", legacyPdfBlockedAt: null } }),
  ]);
  const live = links.filter(({ editionFileId, editionFile }) =>
    editionFile.edition.publication === "LIVE" && editionFile.edition.liveFileId === editionFileId && !editionFile.publicBlockedAt);
  const exactFiles = [...new Set(live.map(({ editionFileId }) => editionFileId))];
  return {
    ...await printImpact(tx, exactFiles),
    storyPages: live.length + oldCopies,
    printFiles: exactFiles.length + oldCopies, oldCopies,
  };
}

export async function blockStoryPrint(tx: Tx, story: Story, now: Date) {
  await tx.edition.updateMany({
    where: { ...legacy(story), legacyPdfBlockedAt: null },
    data: { legacyPdfBlockedAt: now, version: { increment: 1 } },
  });
  await tx.editionFile.updateMany({
    where: { pageLinks: { some: { articleId: story.id } }, publicBlockedAt: null },
    data: { publicBlockedAt: now },
  });
}
