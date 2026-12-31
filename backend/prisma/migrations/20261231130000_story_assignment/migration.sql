ALTER TABLE "Article" ADD COLUMN "imageCaption" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "ArticleRevision" ADD COLUMN "imageCaption" TEXT;
CREATE TYPE "StoryAssignmentRole" AS ENUM ('AUTHOR', 'EDITOR', 'REVIEWER');
CREATE TYPE "AnnotationKind" AS ENUM ('COMMENT', 'SUGGESTION');
CREATE TYPE "AnnotationState" AS ENUM ('OPEN', 'ACCEPTED', 'REJECTED', 'RESOLVED');

CREATE TABLE "StoryAssignment" (
  "id" SERIAL PRIMARY KEY,
  "articleId" INTEGER NOT NULL REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "role" "StoryAssignmentRole" NOT NULL,
  "assignedById" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "dueAt" TIMESTAMP(3),
  "note" TEXT,
  "endedAt" TIMESTAMP(3)
);
CREATE INDEX "StoryAssignment_articleId_endedAt_idx" ON "StoryAssignment" ("articleId", "endedAt");
CREATE INDEX "StoryAssignment_userId_endedAt_idx" ON "StoryAssignment" ("userId", "endedAt");
CREATE UNIQUE INDEX "StoryAssignment_open_key" ON "StoryAssignment" ("articleId", "userId", "role") WHERE "endedAt" IS NULL;

INSERT INTO "StoryAssignment" ("articleId", "userId", "assignedById", "role")
SELECT a."id", u."id", u."id", 'AUTHOR'::"StoryAssignmentRole"
FROM "Article" a JOIN "User" u ON u."id" = a."createdById"
WHERE a."publication" = 'UNRELEASED';

CREATE TABLE "EditionAssignment" (
  "id" SERIAL PRIMARY KEY,
  "editionId" INTEGER NOT NULL REFERENCES "Edition"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "assignedById" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "dueAt" TIMESTAMP(3),
  "note" TEXT,
  "endedAt" TIMESTAMP(3)
);
CREATE INDEX "EditionAssignment_editionId_endedAt_idx" ON "EditionAssignment" ("editionId", "endedAt");
CREATE INDEX "EditionAssignment_userId_endedAt_idx" ON "EditionAssignment" ("userId", "endedAt");
CREATE UNIQUE INDEX "EditionAssignment_open_key" ON "EditionAssignment" ("editionId", "userId") WHERE "endedAt" IS NULL;

INSERT INTO "EditionAssignment" ("editionId", "userId", "assignedById")
SELECT e."id", u."id", u."id" FROM "Edition" e JOIN "User" u ON u."id" = e."createdById";

CREATE TABLE "RevisionAnnotation" (
  "id" SERIAL PRIMARY KEY,
  "revisionId" INTEGER NOT NULL REFERENCES "ArticleRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "authorId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "kind" "AnnotationKind" NOT NULL,
  "state" "AnnotationState" NOT NULL DEFAULT 'OPEN',
  "field" TEXT NOT NULL,
  "quote" TEXT,
  "baseValue" TEXT,
  "text" TEXT NOT NULL,
  "replacement" TEXT,
  "blocking" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3)
);
CREATE INDEX "RevisionAnnotation_revisionId_state_idx" ON "RevisionAnnotation" ("revisionId", "state");

CREATE TABLE "StoryFilter" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "query" JSONB NOT NULL
);
CREATE UNIQUE INDEX "StoryFilter_userId_name_key" ON "StoryFilter" ("userId", "name");

CREATE TABLE "StorySlug" (
  "slug" TEXT PRIMARY KEY,
  "articleId" INTEGER NOT NULL REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "StorySlug_articleId_idx" ON "StorySlug" ("articleId");

CREATE TABLE "ExtractedStory" (
  "editionId" INTEGER NOT NULL,
  "pageNumber" INTEGER NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "articleId" INTEGER NOT NULL REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("editionId", "pageNumber", "fingerprint")
);
CREATE INDEX "ExtractedStory_articleId_idx" ON "ExtractedStory" ("articleId");
CREATE INDEX "Candidate_articleId_idx" ON "Candidate" ("articleId");

ALTER TABLE "Candidate" ADD COLUMN "manualTitle" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "manualByline" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Candidate" c SET
  "manualTitle" = EXISTS (SELECT 1 FROM "AuditEvent" a WHERE a."resourceType" = 'Candidate'
    AND a."resourceId" = c."id"::text AND a."action" = 'candidate.update' AND (a."diff"->'fields') ? 'title'),
  "manualByline" = EXISTS (SELECT 1 FROM "AuditEvent" a WHERE a."resourceType" = 'Candidate'
    AND a."resourceId" = c."id"::text AND a."action" = 'candidate.update' AND (a."diff"->'fields') ? 'byline')
WHERE c."touchedAt" IS NOT NULL;
