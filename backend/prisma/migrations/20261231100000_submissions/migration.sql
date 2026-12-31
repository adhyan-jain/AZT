CREATE TYPE "SubmissionKind" AS ENUM ('NEWS', 'EVENT', 'CORRECTION', 'LISTING', 'CONTACT', 'ADVERTISING');
CREATE TYPE "SubmissionState" AS ENUM ('RECEIVED', 'SCREENING', 'ASSIGNED', 'VERIFYING', 'NEEDS_DETAILS', 'CONVERTED', 'RESOLVED', 'DUPLICATE', 'SPAM', 'REJECTED', 'WITHDRAWN');
CREATE TYPE "SubmissionDirection" AS ENUM ('FROM_SENDER', 'TO_SENDER', 'INTERNAL');

CREATE TABLE "Submission" (
    "id" SERIAL PRIMARY KEY,
    "kind" "SubmissionKind" NOT NULL,
    "reference" TEXT NOT NULL,
    "followUpHash" TEXT NOT NULL,
    "state" "SubmissionState" NOT NULL DEFAULT 'RECEIVED',
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "locality" TEXT,
    "eventDate" DATE,
    "articleId" INTEGER REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "page" INTEGER,
    "listingReference" TEXT,
    "whatsappOk" BOOLEAN NOT NULL DEFAULT false,
    "contactPermission" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "consentText" TEXT NOT NULL,
    "assignedToId" INTEGER REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "duplicateOfId" INTEGER REFERENCES "Submission"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "convertedArticleId" INTEGER REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "convertedAt" TIMESTAMP(3),
    "redactedAt" TIMESTAMP(3),
    "textHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "SubmissionAttachment" (
    "id" SERIAL PRIMARY KEY,
    "submissionId" INTEGER NOT NULL REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "SubmissionMessage" (
    "id" SERIAL PRIMARY KEY,
    "submissionId" INTEGER NOT NULL REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "direction" "SubmissionDirection" NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "Submission_reference_key" ON "Submission"("reference");
CREATE UNIQUE INDEX "Submission_convertedArticleId_key" ON "Submission"("convertedArticleId");
CREATE INDEX "Submission_textHash_createdAt_idx" ON "Submission"("textHash", "createdAt");
CREATE INDEX "Submission_kind_state_createdAt_idx" ON "Submission"("kind", "state", "createdAt");
CREATE INDEX "Submission_assignedToId_createdAt_idx" ON "Submission"("assignedToId", "createdAt");
CREATE UNIQUE INDEX "SubmissionAttachment_storageKey_key" ON "SubmissionAttachment"("storageKey");
CREATE INDEX "SubmissionAttachment_submissionId_idx" ON "SubmissionAttachment"("submissionId");
CREATE INDEX "SubmissionMessage_submissionId_id_idx" ON "SubmissionMessage"("submissionId", "id");
