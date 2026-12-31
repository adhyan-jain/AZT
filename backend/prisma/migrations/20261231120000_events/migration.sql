CREATE TYPE "EventKind" AS ENUM ('EVENT', 'COMPETITION');
CREATE TYPE "EventState" AS ENUM ('DRAFT', 'PUBLISHED', 'POSTPONED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "EntryState" AS ENUM ('PENDING', 'ACCEPTED', 'WAITLISTED', 'DECLINED', 'ATTENDED', 'WITHDRAWN');
CREATE TYPE "EventAssetKind" AS ENUM ('COVER', 'GALLERY');

CREATE TABLE "Event" (
    "id" SERIAL PRIMARY KEY,
    "kind" "EventKind" NOT NULL,
    "state" "EventState" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "mapUrl" TEXT,
    "organiser" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "registrationOpen" BOOLEAN NOT NULL DEFAULT false,
    "registrationOpensAt" TIMESTAMP(3),
    "registrationClosesAt" TIMESTAMP(3),
    "capacity" INTEGER,
    "waitlistEnabled" BOOLEAN NOT NULL DEFAULT false,
    "rules" TEXT NOT NULL,
    "contact" TEXT,
    "publicNote" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "storyId" INTEGER REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "coverAssetId" TEXT,
    "resultsApprovedAt" TIMESTAMP(3),
    "resultsApprovedById" INTEGER REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "galleryApprovedAt" TIMESTAMP(3),
    "galleryApprovedById" INTEGER REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Event_slug_key" ON "Event"("slug");
CREATE UNIQUE INDEX "Event_coverAssetId_key" ON "Event"("coverAssetId");
CREATE INDEX "Event_state_startsAt_idx" ON "Event"("state", "startsAt");

CREATE TABLE "AgeBand" (
    "id" SERIAL PRIMARY KEY,
    "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "label" TEXT NOT NULL,
    "minAge" INTEGER NOT NULL,
    "maxAge" INTEGER NOT NULL,
    "capacity" INTEGER
);
CREATE INDEX "AgeBand_eventId_idx" ON "AgeBand"("eventId");

CREATE TABLE "EventEntry" (
    "id" SERIAL PRIMARY KEY,
    "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "reference" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "participantName" TEXT NOT NULL,
    "identityName" TEXT NOT NULL,
    "dateOfBirth" DATE,
    "ageBandId" INTEGER REFERENCES "AgeBand"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "phone" TEXT,
    "email" TEXT,
    "locality" TEXT NOT NULL,
    "isMinor" BOOLEAN NOT NULL,
    "guardianName" TEXT,
    "guardianPhone" TEXT,
    "guardianConsentAt" TIMESTAMP(3),
    "guardianConsentVersion" TEXT,
    "publishResultConsentAt" TIMESTAMP(3),
    "publishPhotoConsentAt" TIMESTAMP(3),
    "state" "EntryState" NOT NULL DEFAULT 'PENDING',
    "waitlistedAt" TIMESTAMP(3),
    "note" TEXT,
    "resultRank" INTEGER,
    "resultText" TEXT,
    "resultCleared" BOOLEAN NOT NULL DEFAULT false,
    "duplicateOfId" INTEGER REFERENCES "EventEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "redactedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "EventEntry_reference_key" ON "EventEntry"("reference");
CREATE INDEX "EventEntry_eventId_state_waitlistedAt_idx" ON "EventEntry"("eventId", "state", "waitlistedAt");
CREATE INDEX "EventEntry_eventId_identityName_idx" ON "EventEntry"("eventId", "identityName");
CREATE INDEX "EventEntry_ageBandId_idx" ON "EventEntry"("ageBandId");

CREATE TABLE "EventAsset" (
    "id" TEXT PRIMARY KEY,
    "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "kind" "EventAssetKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EventAsset_eventId_idx" ON "EventAsset"("eventId");
ALTER TABLE "Event" ADD CONSTRAINT "Event_coverAssetId_fkey" FOREIGN KEY ("coverAssetId")
    REFERENCES "EventAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "EventPhoto" (
    "id" SERIAL PRIMARY KEY,
    "eventId" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "assetId" TEXT NOT NULL REFERENCES "EventAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "caption" TEXT NOT NULL,
    "credit" TEXT NOT NULL,
    "altText" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "cleared" BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "EventPhoto_assetId_key" ON "EventPhoto"("assetId");
CREATE INDEX "EventPhoto_eventId_order_idx" ON "EventPhoto"("eventId", "order");

CREATE TABLE "_CommunityToEvent" (
    "A" INTEGER NOT NULL REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "B" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_CommunityToEvent_AB_pkey" PRIMARY KEY ("A", "B")
);
CREATE INDEX "_CommunityToEvent_B_index" ON "_CommunityToEvent"("B");

CREATE TABLE "_EventToRegion" (
    "A" INTEGER NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "B" INTEGER NOT NULL REFERENCES "Region"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_EventToRegion_AB_pkey" PRIMARY KEY ("A", "B")
);
CREATE INDEX "_EventToRegion_B_index" ON "_EventToRegion"("B");

CREATE TABLE "_EventEntryToEventPhoto" (
    "A" INTEGER NOT NULL REFERENCES "EventEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "B" INTEGER NOT NULL REFERENCES "EventPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_EventEntryToEventPhoto_AB_pkey" PRIMARY KEY ("A", "B")
);
CREATE INDEX "_EventEntryToEventPhoto_B_index" ON "_EventEntryToEventPhoto"("B");
