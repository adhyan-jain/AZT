ALTER TYPE "EditionFileState" ADD VALUE 'NEEDS_EXPORT';
ALTER TYPE "EditionFileState" ADD VALUE 'ARCHIVED';
ALTER TYPE "EditionFileState" ADD VALUE 'INTERRUPTED';
ALTER TYPE "ImportRunState" ADD VALUE 'NEEDS_EXPORT';
ALTER TYPE "ImportRunState" ADD VALUE 'PREFLIGHT';
ALTER TYPE "ImportRunState" ADD VALUE 'PAUSED';
ALTER TYPE "ImportRunState" ADD VALUE 'BLOCKED';

CREATE TYPE "IntakeKind" AS ENUM ('PDF', 'QUARK', 'BUNDLE', 'TEXT');
CREATE TYPE "IntakeValidation" AS ENUM ('QUARANTINED', 'VALIDATED', 'REJECTED');

ALTER TABLE "Edition" ADD COLUMN "expectedPages" INTEGER;
ALTER TABLE "EditionFile"
  ADD COLUMN "kind" "IntakeKind" NOT NULL DEFAULT 'PDF',
  ADD COLUMN "validation" "IntakeValidation",
  ADD COLUMN "scanStatus" TEXT,
  ADD COLUMN "evidence" JSONB,
  ADD COLUMN "intakeMetadata" JSONB,
  ADD COLUMN "pdfSha256" TEXT,
  ADD COLUMN "pdfSize" INTEGER,
  ADD COLUMN "publicPdf" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "publicPdfSha256" TEXT,
  ADD COLUMN "exportForId" INTEGER,
  ADD CONSTRAINT "EditionFile_exportForId_fkey" FOREIGN KEY ("exportForId")
    REFERENCES "EditionFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EditionPage" ADD COLUMN "printLabel" TEXT;
ALTER TABLE "CandidateBlock" ADD COLUMN "provenance" JSONB;

UPDATE "EditionFile" SET validation = 'QUARANTINED' WHERE state IN ('UPLOADING', 'CHECKING');
UPDATE "EditionFile" SET validation = 'REJECTED' WHERE state = 'REJECTED';
