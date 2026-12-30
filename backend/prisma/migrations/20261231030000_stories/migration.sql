
-- CreateEnum
CREATE TYPE "ArticlePublication" AS ENUM ('UNRELEASED', 'LIVE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "RevisionState" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SCHEDULED', 'RELEASED', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "correctionNote" TEXT,
ADD COLUMN     "createdById" INTEGER,
ADD COLUMN     "imageAlt" TEXT,
ADD COLUMN     "imageCredit" TEXT,
ADD COLUMN     "liveRevisionId" INTEGER,
ADD COLUMN     "publication" "ArticlePublication" NOT NULL DEFAULT 'UNRELEASED',
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "searchText" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "withdrawReason" TEXT,
ADD COLUMN     "withdrawnAt" TIMESTAMP(3),
ADD COLUMN     "workingRevisionId" INTEGER;

-- CreateTable
CREATE TABLE "ArticleRevision" (
    "id" SERIAL NOT NULL,
    "articleId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "state" "RevisionState" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "content" TEXT,
    "author" TEXT,
    "featuredImage" TEXT,
    "imageAlt" TEXT,
    "imageCredit" TEXT,
    "regionIds" INTEGER[],
    "communityIds" INTEGER[],
    "categoryIds" INTEGER[],
    "contentHash" TEXT NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" INTEGER,
    "approvedAt" TIMESTAMP(3),
    "reviewReason" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "scheduledById" INTEGER,
    "releasedAt" TIMESTAMP(3),
    "releasedById" INTEGER,
    "correctionNote" TEXT,

    CONSTRAINT "ArticleRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticlePageLink" (
    "id" SERIAL NOT NULL,
    "articleId" INTEGER NOT NULL,
    "editionFileId" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "regions" JSONB NOT NULL DEFAULT '[]',
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticlePageLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArticleRevision_articleId_number_key" ON "ArticleRevision"("articleId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "ArticlePageLink_articleId_editionFileId_pageNumber_key" ON "ArticlePageLink"("articleId", "editionFileId", "pageNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Article_liveRevisionId_key" ON "Article"("liveRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Article_workingRevisionId_key" ON "Article"("workingRevisionId");

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_workingRevisionId_fkey" FOREIGN KEY ("workingRevisionId") REFERENCES "ArticleRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleRevision" ADD CONSTRAINT "ArticleRevision_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticlePageLink" ADD CONSTRAINT "ArticlePageLink_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticlePageLink" ADD CONSTRAINT "ArticlePageLink_editionFileId_fkey" FOREIGN KEY ("editionFileId") REFERENCES "EditionFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: one revision per article, RELEASED if it was published and DRAFT if
-- not. No existing column is rewritten.
INSERT INTO "ArticleRevision" ("articleId", "number", "state", "title", "excerpt", "content", "author", "featuredImage",
    "regionIds", "communityIds", "categoryIds", "contentHash", "createdAt", "updatedAt", "releasedAt")
SELECT a.id, 1, (CASE WHEN a."isPublished" THEN 'RELEASED' ELSE 'DRAFT' END)::"RevisionState",
    a."title", a."excerpt", a."content", a."author", a."featuredImage",
    ARRAY(SELECT "regionId" FROM "ArticleRegion" WHERE "articleId" = a.id ORDER BY 1),
    ARRAY(SELECT "communityId" FROM "ArticleCommunity" WHERE "articleId" = a.id ORDER BY 1),
    ARRAY(SELECT "categoryId" FROM "ArticleCategory" WHERE "articleId" = a.id ORDER BY 1),
    -- Computed when a revision is approved.
    '', a."createdAt", a."updatedAt", CASE WHEN a."isPublished" THEN a."updatedAt" END
FROM "Article" a;

UPDATE "Article" a SET
    "workingRevisionId" = r.id,
    "liveRevisionId" = CASE WHEN a."isPublished" THEN r.id END,
    "publication" = (CASE WHEN a."isPublished" THEN 'LIVE' ELSE 'UNRELEASED' END)::"ArticlePublication",
    "releasedAt" = CASE WHEN a."isPublished" THEN a."updatedAt" END,
    "searchText" = btrim(regexp_replace(regexp_replace(normalize(coalesce(a."content", ''), NFC), '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g'))
FROM "ArticleRevision" r
WHERE r."articleId" = a.id;
