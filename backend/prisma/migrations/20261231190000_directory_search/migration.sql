ALTER TABLE "ArticleRevision" ADD COLUMN "subjectIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "EditionPage" ADD COLUMN "publicText" TEXT;

CREATE TYPE "SubjectKind" AS ENUM ('PERSON', 'ORGANISATION', 'PLACE', 'TOPIC', 'COMMUNITY');
CREATE TYPE "PlaceKind" AS ENUM ('DELHI_ZONE', 'LOCALITY', 'NCR_TOWN');
CREATE TYPE "ListingKind" AS ENUM ('PERSON', 'ORGANISATION', 'BUSINESS');
CREATE TYPE "ListingState" AS ENUM ('DRAFT', 'REVIEW', 'LIVE', 'EXPIRED', 'WITHDRAWN');
CREATE TYPE "ListingField" AS ENUM ('NAME', 'DESCRIPTION', 'COMMUNITY', 'LOCALITY', 'WEBSITE', 'PHOTO');

CREATE TABLE "Subject" (
  "id" SERIAL NOT NULL,
  "kind" "SubjectKind" NOT NULL,
  "legacyId" INTEGER,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "aliasTerms" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "nameEn" TEXT NOT NULL DEFAULT '',
  "descriptionEn" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "order" INTEGER NOT NULL DEFAULT 0,
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "placeKind" "PlaceKind",
  "parentId" INTEGER,
  "mergedIntoId" INTEGER,
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "Subject_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Subject_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Subject_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Subject_kind_slug_key" ON "Subject"("kind", "slug");
CREATE UNIQUE INDEX "Subject_kind_legacyId_key" ON "Subject"("kind", "legacyId");

CREATE TABLE "SubjectSlug" (
  "kind" "SubjectKind" NOT NULL,
  "slug" TEXT NOT NULL,
  "subjectId" INTEGER NOT NULL,
  CONSTRAINT "SubjectSlug_pkey" PRIMARY KEY ("kind", "slug"),
  CONSTRAINT "SubjectSlug_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "SubjectMerge" (
  "id" SERIAL NOT NULL,
  "sourceId" INTEGER NOT NULL,
  "targetId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "undoneAt" TIMESTAMP(3),
  CONSTRAINT "SubjectMerge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SubjectMerge_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SubjectMerge_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "SubjectAffiliation" (
  "personId" INTEGER NOT NULL,
  "organisationId" INTEGER NOT NULL,
  "role" TEXT NOT NULL,
  "startsOn" DATE NOT NULL,
  "endsOn" DATE,
  "evidence" TEXT NOT NULL,
  CONSTRAINT "SubjectAffiliation_pkey" PRIMARY KEY ("personId", "organisationId", "role", "startsOn"),
  CONSTRAINT "SubjectAffiliation_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SubjectAffiliation_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "_ArticleToSubject" (
  "A" INTEGER NOT NULL,
  "B" INTEGER NOT NULL,
  CONSTRAINT "_ArticleToSubject_AB_pkey" PRIMARY KEY ("A", "B"),
  CONSTRAINT "_ArticleToSubject_A_fkey" FOREIGN KEY ("A") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "_ArticleToSubject_B_fkey" FOREIGN KEY ("B") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "_ArticleToSubject_B_index" ON "_ArticleToSubject"("B");

INSERT INTO "Region" ("name", "slug") VALUES ('जनकपुरी', 'janakpuri') ON CONFLICT ("slug") DO NOTHING;
INSERT INTO "Subject" ("kind", "legacyId", "slug", "name", "placeKind")
SELECT 'PLACE', "id", "slug", "name", CASE WHEN "slug" = 'janakpuri' THEN 'LOCALITY'::"PlaceKind" END FROM "Region";
INSERT INTO "Subject" ("kind", "legacyId", "slug", "name") SELECT 'COMMUNITY', "id", "slug", "name" FROM "Community";
INSERT INTO "Subject" ("kind", "legacyId", "slug", "name") SELECT 'TOPIC', "id", "slug", "name" FROM "Category";
UPDATE "Subject" SET "aliases" = ARRAY['Janakpuri', 'Janak Puri'], "aliasTerms" = ARRAY['janakpuri', 'janak puri'] WHERE "kind" = 'PLACE' AND "slug" = 'janakpuri';

INSERT INTO "_ArticleToSubject" ("A", "B")
SELECT "articleId", s.id FROM "ArticleRegion" j JOIN "Subject" s ON s.kind = 'PLACE' AND s."legacyId" = j."regionId"
UNION ALL
SELECT "articleId", s.id FROM "ArticleCommunity" j JOIN "Subject" s ON s.kind = 'COMMUNITY' AND s."legacyId" = j."communityId"
UNION ALL
SELECT "articleId", s.id FROM "ArticleCategory" j JOIN "Subject" s ON s.kind = 'TOPIC' AND s."legacyId" = j."categoryId";

CREATE TABLE "DirectoryListing" (
  "id" SERIAL NOT NULL,
  "slug" TEXT NOT NULL,
  "kind" "ListingKind" NOT NULL,
  "state" "ListingState" NOT NULL DEFAULT 'DRAFT',
  "consentPurpose" TEXT,
  "consentEvidence" TEXT,
  "consentAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "DirectoryListing_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DirectoryListing_slug_key" ON "DirectoryListing"("slug");
CREATE TABLE "DirectoryField" (
  "listingId" INTEGER NOT NULL,
  "field" "ListingField" NOT NULL,
  "value" TEXT NOT NULL,
  "approved" BOOLEAN NOT NULL DEFAULT false,
  "assetName" TEXT,
  CONSTRAINT "DirectoryField_pkey" PRIMARY KEY ("listingId", "field"),
  CONSTRAINT "DirectoryField_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "DirectoryListing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DirectoryField_assetName_fkey" FOREIGN KEY ("assetName") REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE
);
