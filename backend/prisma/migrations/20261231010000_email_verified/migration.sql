-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- Accounts that already exist are trusted, so current staff keep working.
UPDATE "User" SET "emailVerifiedAt" = "createdAt";
