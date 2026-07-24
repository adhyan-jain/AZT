-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "author" TEXT,
ADD COLUMN     "score" INTEGER NOT NULL DEFAULT 0;
