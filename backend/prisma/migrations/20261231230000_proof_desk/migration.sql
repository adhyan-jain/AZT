ALTER TYPE "CandidateState" ADD VALUE 'SUPERSEDED';
ALTER TABLE "Job" ADD COLUMN "result" JSONB;
ALTER TABLE "Candidate"
  ADD COLUMN "flagResolutions" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "reconciliation" TEXT;
ALTER TABLE "CandidateBlock"
  ADD COLUMN "transcript" TEXT,
  ADD COLUMN "detached" BOOLEAN NOT NULL DEFAULT false;

UPDATE "CandidateBlock" b
SET "transcript" = CASE WHEN b.source = 'MANUAL' THEN (
  SELECT string_agg(line->>'normalizedText', E'\n' ORDER BY ordinal)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.provenance->'lines') = 'array'
    THEN b.provenance->'lines' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(line, ordinal)
) ELSE b.text END;

CREATE TABLE "ProofChange" (
  "id" SERIAL NOT NULL,
  "runId" INTEGER NOT NULL,
  "candidateIds" INTEGER[],
  "action" TEXT NOT NULL,
  "before" JSONB NOT NULL,
  "after" JSONB NOT NULL,
  "effect" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "undoneAt" TIMESTAMP(3),
  CONSTRAINT "ProofChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProofChange_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ImportRun"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ProofChange_runId_id_idx" ON "ProofChange"("runId", "id");
CREATE INDEX "ProofChange_candidateIds_idx" ON "ProofChange" USING GIN ("candidateIds");
