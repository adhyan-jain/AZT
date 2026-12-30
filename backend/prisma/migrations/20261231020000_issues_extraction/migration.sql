-- CreateEnum
CREATE TYPE "EditionPublication" AS ENUM ('UNRELEASED', 'LIVE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EditionFileState" AS ENUM ('UPLOADING', 'CHECKING', 'READY', 'REJECTED', 'REPLACED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PageState" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportRunState" AS ENUM ('QUEUED', 'RUNNING', 'REVIEW_READY', 'COMPLETED', 'PARTIAL', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportPageState" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "CandidateState" AS ENUM ('NEEDS_REVIEW', 'VERIFIED', 'DRAFT_CREATED', 'LINKED', 'EXCLUDED', 'SPLIT', 'MERGED');

-- CreateEnum
CREATE TYPE "CandidateKind" AS ENUM ('STORY', 'AD', 'NOTICE', 'UNCERTAIN');

-- CreateEnum
CREATE TYPE "BlockRole" AS ENUM ('HEADLINE', 'DECK', 'BYLINE', 'BODY', 'CAPTION', 'IMAGE');

-- CreateEnum
CREATE TYPE "BlockSource" AS ENUM ('TEXT', 'OCR', 'MANUAL');

-- AlterTable
ALTER TABLE "Edition" ADD COLUMN     "approvalHash" TEXT,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" INTEGER,
ADD COLUMN     "approvedFileId" INTEGER,
ADD COLUMN     "coverPage" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "createdById" INTEGER,
ADD COLUMN     "issueNo" INTEGER,
ADD COLUMN     "liveCoverPage" INTEGER,
ADD COLUMN     "liveFileId" INTEGER,
ADD COLUMN     "price" DOUBLE PRECISION,
ADD COLUMN     "publication" "EditionPublication" NOT NULL DEFAULT 'UNRELEASED',
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "special" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "withdrawReason" TEXT,
ADD COLUMN     "withdrawnAt" TIMESTAMP(3),
ADD COLUMN     "year" INTEGER;

-- CreateTable
CREATE TABLE "EditionFile" (
    "id" SERIAL NOT NULL,
    "editionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT,
    "state" "EditionFileState" NOT NULL DEFAULT 'UPLOADING',
    "partSize" INTEGER NOT NULL DEFAULT 5242880,
    "uploadId" TEXT,
    "pageCount" INTEGER,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "checkedAt" TIMESTAMP(3),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditionFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditionPage" (
    "id" SERIAL NOT NULL,
    "fileId" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "widthPt" DOUBLE PRECISION,
    "heightPt" DOUBLE PRECISION,
    "rotation" INTEGER NOT NULL DEFAULT 0,
    "textContent" TEXT,
    "textQuality" TEXT,
    "state" "PageState" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditionPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportRun" (
    "id" SERIAL NOT NULL,
    "editionFileId" INTEGER NOT NULL,
    "state" "ImportRunState" NOT NULL DEFAULT 'QUEUED',
    "engineVersion" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportPage" (
    "id" SERIAL NOT NULL,
    "runId" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "state" "ImportPageState" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "stats" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Candidate" (
    "id" SERIAL NOT NULL,
    "runId" INTEGER NOT NULL,
    "state" "CandidateState" NOT NULL DEFAULT 'NEEDS_REVIEW',
    "kind" "CandidateKind" NOT NULL DEFAULT 'UNCERTAIN',
    "title" TEXT,
    "byline" TEXT,
    "confidence" DOUBLE PRECISION,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "order" INTEGER NOT NULL DEFAULT 0,
    "articleId" INTEGER,
    "touchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateBlock" (
    "id" SERIAL NOT NULL,
    "candidateId" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "bbox" JSONB NOT NULL,
    "role" "BlockRole" NOT NULL DEFAULT 'BODY',
    "text" TEXT NOT NULL DEFAULT '',
    "source" "BlockSource" NOT NULL DEFAULT 'TEXT',
    "confidence" DOUBLE PRECISION,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EditionFile_editionId_idx" ON "EditionFile"("editionId");

-- CreateIndex
CREATE UNIQUE INDEX "EditionPage_fileId_pageNumber_key" ON "EditionPage"("fileId", "pageNumber");

-- CreateIndex
CREATE INDEX "ImportRun_editionFileId_idx" ON "ImportRun"("editionFileId");

-- CreateIndex
CREATE UNIQUE INDEX "ImportPage_runId_pageNumber_key" ON "ImportPage"("runId", "pageNumber");

-- CreateIndex
CREATE INDEX "Candidate_runId_idx" ON "Candidate"("runId");

-- CreateIndex
CREATE INDEX "CandidateBlock_candidateId_idx" ON "CandidateBlock"("candidateId");

-- AddForeignKey
ALTER TABLE "EditionFile" ADD CONSTRAINT "EditionFile_editionId_fkey" FOREIGN KEY ("editionId") REFERENCES "Edition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditionPage" ADD CONSTRAINT "EditionPage_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "EditionFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportRun" ADD CONSTRAINT "ImportRun_editionFileId_fkey" FOREIGN KEY ("editionFileId") REFERENCES "EditionFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportPage" ADD CONSTRAINT "ImportPage_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ImportRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Candidate" ADD CONSTRAINT "Candidate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ImportRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateBlock" ADD CONSTRAINT "CandidateBlock_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Issues that already have a public PDF were live before this column existed.
UPDATE "Edition" SET "publication" = 'LIVE', "releasedAt" = "createdAt" WHERE "pdfUrl" IS NOT NULL;
