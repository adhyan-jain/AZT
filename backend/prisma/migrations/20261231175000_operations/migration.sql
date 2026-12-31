ALTER TABLE "MediaAsset" ADD COLUMN "purgedAt" TIMESTAMP(3);
ALTER TABLE "MediaVersion" ADD COLUMN "size" INTEGER;

CREATE TABLE "AnalyticsDaily" (
  "date" DATE NOT NULL,
  "metric" TEXT NOT NULL,
  "subjectType" TEXT NOT NULL DEFAULT '',
  "subjectId" TEXT NOT NULL DEFAULT '',
  "count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "AnalyticsDaily_pkey" PRIMARY KEY ("date", "metric", "subjectType", "subjectId")
);

CREATE TYPE "NotificationKind" AS ENUM ('ASSIGNED', 'RETURNED', 'APPROVED', 'JOB_FAILED', 'SCHEDULE_FAILED');

CREATE TABLE "CmsNotification" (
  "id" SERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "kind" "NotificationKind" NOT NULL,
  "source" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMP(3),
  CONSTRAINT "CmsNotification_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CmsNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CmsNotification_userId_kind_source_key" ON "CmsNotification" ("userId", "kind", "source");
CREATE INDEX "CmsNotification_userId_readAt_id_idx" ON "CmsNotification" ("userId", "readAt", "id");

CREATE TABLE "CmsNotificationPreference" (
  "userId" INTEGER NOT NULL,
  "kind" "NotificationKind" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "CmsNotificationPreference_pkey" PRIMARY KEY ("userId", "kind"),
  CONSTRAINT "CmsNotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "OperationsSettings" (
  "id" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "issueDay" INTEGER NOT NULL DEFAULT 13,
  "ocrWorkers" INTEGER NOT NULL DEFAULT 2,
  "cacheDays" INTEGER NOT NULL DEFAULT 30,
  "cachePruneLimit" INTEGER NOT NULL DEFAULT 500,
  "dailyExtractionJobs" INTEGER NOT NULL DEFAULT 500,
  "publicAnalytics" BOOLEAN NOT NULL DEFAULT true,
  "cmsNotifications" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "OperationsSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkerStatus" (
  "kind" TEXT NOT NULL,
  "heartbeatAt" TIMESTAMP(3) NOT NULL,
  "cacheBytes" BIGINT,
  "cacheEntries" INTEGER,
  "cacheAt" TIMESTAMP(3),
  CONSTRAINT "WorkerStatus_pkey" PRIMARY KEY ("kind")
);

CREATE TABLE "ExtractionUsage" (
  "date" DATE NOT NULL,
  "pages" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ExtractionUsage_pkey" PRIMARY KEY ("date")
);

ALTER TABLE "Job" ADD COLUMN "deadNotifiedAt" TIMESTAMP(3);

ALTER TABLE "EventAsset" ADD COLUMN "size" INTEGER;
