CREATE TYPE "DistributionKind" AS ENUM ('STORY', 'ISSUE');
CREATE TYPE "DistributionAction" AS ENUM ('PUBLISH', 'UPDATE', 'WITHDRAW', 'RIGHTS_REVOKED');
CREATE TYPE "FeedScope" AS ENUM ('STORIES', 'ISSUES', 'BOTH');

CREATE TABLE "DistributionChange" (
  "id" BIGSERIAL NOT NULL,
  "kind" "DistributionKind" NOT NULL,
  "objectId" INTEGER NOT NULL,
  "action" "DistributionAction" NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "issueRevision" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "DistributionChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DistributionChange_kind_id_idx" ON "DistributionChange" ("kind", "id");
CREATE INDEX "DistributionChange_kind_objectId_issueRevision_action_idx" ON "DistributionChange" ("kind", "objectId", "issueRevision", "action");

CREATE TABLE "FeedToken" (
  "id" SERIAL NOT NULL,
  "label" TEXT NOT NULL,
  "scope" "FeedScope" NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "FeedToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FeedToken_tokenHash_key" ON "FeedToken" ("tokenHash");

ALTER TABLE "OperationsSettings" ADD COLUMN "analyticsDays" INTEGER NOT NULL DEFAULT 365;
