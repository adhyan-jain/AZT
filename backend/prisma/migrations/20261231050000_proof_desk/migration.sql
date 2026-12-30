-- Additive: proof-desk version checks and split/merge traceability.
ALTER TABLE "Candidate" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Candidate" ADD COLUMN "sourceIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
