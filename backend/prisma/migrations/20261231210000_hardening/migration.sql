CREATE TABLE "PasswordReset" (
    "userId" INTEGER NOT NULL,
    "issuerId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");
ALTER TYPE "AnnotationState" ADD VALUE 'OBSOLETE';

ALTER TABLE "EventEntry"
  ADD COLUMN "publicationConsentVersion" TEXT,
  ADD COLUMN "publicationConsentExpiresAt" TIMESTAMP(3),
  ADD COLUMN "resultConsentRevokedAt" TIMESTAMP(3),
  ADD COLUMN "photoConsentRevokedAt" TIMESTAMP(3);

ALTER TABLE "EditionFile" ADD COLUMN "publicBlockedAt" TIMESTAMP(3);
ALTER TABLE "Edition" ADD COLUMN "legacyPdfBlockedAt" TIMESTAMP(3);

-- Join only to the exact released file if the printed page exists.
INSERT INTO "ArticlePageLink" ("articleId", "editionFileId", "pageNumber", "verified")
SELECT a.id, p."fileId", p."pageNumber", false
FROM "Article" a
JOIN "Edition" e ON e.id = a."editionId"
JOIN "EditionPage" p ON p."fileId" = e."liveFileId" AND p."pageNumber" = a."pdfPageNumber"
WHERE a."pdfPageNumber" > 0
  AND NOT EXISTS (SELECT 1 FROM "ArticlePageLink" l WHERE l."articleId" = a.id)
ON CONFLICT ("articleId", "editionFileId", "pageNumber") DO NOTHING;

ALTER TABLE "Edition" ADD COLUMN "approvedStorySelection" JSONB;
