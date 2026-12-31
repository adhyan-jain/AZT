CREATE TYPE "SiteKind" AS ENUM ('home', 'menus', 'footer', 'notice', 'social', 'seo', 'publication');
CREATE TYPE "SiteState" AS ENUM ('DRAFT', 'LIVE', 'ARCHIVED');
CREATE TYPE "CollectionType" AS ENUM ('TOPIC', 'KRANTIKARI', 'GALLERY');
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO', 'SUBTITLE', 'EVIDENCE');
CREATE TYPE "GalleryState" AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN');

CREATE TABLE "SiteDocument" ("key" "SiteKind" PRIMARY KEY, "version" integer NOT NULL DEFAULT 0);
CREATE TABLE "StaticPage" ("slug" text PRIMARY KEY, "version" integer NOT NULL DEFAULT 0);
CREATE TABLE "SiteRevision" (
  "id" serial PRIMARY KEY, "documentKey" "SiteKind" REFERENCES "SiteDocument"("key") ON DELETE RESTRICT ON UPDATE CASCADE,
  "pageSlug" text REFERENCES "StaticPage"("slug") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version" integer NOT NULL, "payload" jsonb NOT NULL, "state" "SiteState" NOT NULL DEFAULT 'DRAFT',
  "activateAt" timestamp(3), "deactivateAt" timestamp(3),
  "authorId" integer REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("documentKey", "pageSlug") = 1),
  CHECK ("state" <> 'LIVE' OR "activateAt" IS NOT NULL),
  CHECK ("deactivateAt" IS NULL OR ("activateAt" IS NOT NULL AND "activateAt" < "deactivateAt"))
);
CREATE UNIQUE INDEX "SiteRevision_documentKey_version_key" ON "SiteRevision" ("documentKey", "version");
CREATE UNIQUE INDEX "SiteRevision_pageSlug_version_key" ON "SiteRevision" ("pageSlug", "version");
CREATE INDEX "SiteRevision_documentKey_state_idx" ON "SiteRevision" ("documentKey", "state");
CREATE INDEX "SiteRevision_pageSlug_state_idx" ON "SiteRevision" ("pageSlug", "state");
CREATE UNIQUE INDEX "SiteRevision_one_live_document" ON "SiteRevision" ("documentKey") WHERE "state" = 'LIVE';
CREATE UNIQUE INDEX "SiteRevision_one_live_page" ON "SiteRevision" ("pageSlug") WHERE "state" = 'LIVE';

CREATE TABLE "Collection" (
  "slug" text PRIMARY KEY, "label" text NOT NULL, "type" "CollectionType" NOT NULL,
  "intro" text NOT NULL DEFAULT '', "order" integer NOT NULL DEFAULT 0, "hidden" boolean NOT NULL DEFAULT false,
  "emptyText" text NOT NULL DEFAULT '', "version" integer NOT NULL DEFAULT 1
);
CREATE TABLE "Tag" ("id" serial PRIMARY KEY, "slug" text NOT NULL, "name" text NOT NULL);
CREATE UNIQUE INDEX "Tag_slug_key" ON "Tag" ("slug");
ALTER TABLE "ArticleRevision" ADD COLUMN "tagIds" integer[] DEFAULT ARRAY[]::integer[];

CREATE TABLE "MediaAsset" (
  "name" text PRIMARY KEY, "objectName" text NOT NULL, "kind" "MediaKind" NOT NULL DEFAULT 'IMAGE',
  "alt" text NOT NULL DEFAULT '', "caption" text NOT NULL DEFAULT '', "credit" text NOT NULL DEFAULT '',
  "rights" text NOT NULL DEFAULT '', "rightsExpiresAt" timestamp(3), "focalX" double precision NOT NULL DEFAULT 0.5,
  "focalY" double precision NOT NULL DEFAULT 0.5, "archivedAt" timestamp(3), "revokedAt" timestamp(3),
  "version" integer NOT NULL DEFAULT 1, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "MediaAsset_objectName_key" ON "MediaAsset" ("objectName");
CREATE TABLE "MediaVersion" (
  "objectName" text PRIMARY KEY, "assetName" text NOT NULL REFERENCES "MediaAsset"("name") ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MediaVersion_assetName_idx" ON "MediaVersion" ("assetName");

CREATE TABLE "Gallery" (
  "slug" text PRIMARY KEY, "title" text NOT NULL, "collectionSlug" text REFERENCES "Collection"("slug") ON DELETE SET NULL ON UPDATE CASCADE,
  "coverName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "state" "GalleryState" NOT NULL DEFAULT 'DRAFT', "version" integer NOT NULL DEFAULT 1
);
CREATE TABLE "GalleryItem" (
  "gallerySlug" text NOT NULL REFERENCES "Gallery"("slug") ON DELETE CASCADE ON UPDATE CASCADE,
  "order" integer NOT NULL, "assetName" text NOT NULL REFERENCES "MediaAsset"("name") ON DELETE RESTRICT ON UPDATE CASCADE,
  "caption" text NOT NULL DEFAULT '', PRIMARY KEY ("gallerySlug", "order")
);
CREATE INDEX "GalleryItem_assetName_idx" ON "GalleryItem" ("assetName");
CREATE TABLE "VideoItem" (
  "slug" text PRIMARY KEY, "title" text NOT NULL, "youtubeId" text,
  "fileName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "posterName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "subtitlesName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "state" "GalleryState" NOT NULL DEFAULT 'DRAFT', "version" integer NOT NULL DEFAULT 1
);
CREATE TABLE "TimelineEntry" (
  "id" serial PRIMARY KEY, "date" text NOT NULL, "title" text NOT NULL, "text" text NOT NULL,
  "pictureName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "evidenceText" text NOT NULL DEFAULT '', "evidenceName" text, "confirmedBy" integer, "confirmedAt" timestamp(3),
  "version" integer NOT NULL DEFAULT 1
);
CREATE TABLE "TeamMember" (
  "id" serial PRIMARY KEY, "name" text NOT NULL, "role" text NOT NULL, "from" text, "to" text,
  "photoName" text REFERENCES "MediaAsset"("name") ON DELETE SET NULL ON UPDATE CASCADE,
  "bio" text NOT NULL DEFAULT '', "order" integer NOT NULL DEFAULT 0,
  "confirmedBy" integer, "confirmedAt" timestamp(3), "version" integer NOT NULL DEFAULT 1
);
CREATE TABLE "SiteLinkCheck" (
  "id" serial PRIMARY KEY, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checked" integer NOT NULL, "broken" jsonb NOT NULL
);

CREATE TABLE "_ArticleToTag" ("A" integer NOT NULL REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE, "B" integer NOT NULL REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_ArticleToTag_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_ArticleToTag_B_index" ON "_ArticleToTag" ("B");
CREATE TABLE "_CategoryToCollection" ("A" integer NOT NULL REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE, "B" text NOT NULL REFERENCES "Collection"("slug") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_CategoryToCollection_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_CategoryToCollection_B_index" ON "_CategoryToCollection" ("B");
CREATE TABLE "_CollectionToCommunity" ("A" text NOT NULL REFERENCES "Collection"("slug") ON DELETE CASCADE ON UPDATE CASCADE, "B" integer NOT NULL REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_CollectionToCommunity_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_CollectionToCommunity_B_index" ON "_CollectionToCommunity" ("B");
CREATE TABLE "_CollectionToRegion" ("A" text NOT NULL REFERENCES "Collection"("slug") ON DELETE CASCADE ON UPDATE CASCADE, "B" integer NOT NULL REFERENCES "Region"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_CollectionToRegion_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_CollectionToRegion_B_index" ON "_CollectionToRegion" ("B");
CREATE TABLE "_CollectionToTag" ("A" text NOT NULL REFERENCES "Collection"("slug") ON DELETE CASCADE ON UPDATE CASCADE, "B" integer NOT NULL REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_CollectionToTag_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_CollectionToTag_B_index" ON "_CollectionToTag" ("B");
CREATE TABLE "_MediaAssetToTag" ("A" text NOT NULL REFERENCES "MediaAsset"("name") ON DELETE CASCADE ON UPDATE CASCADE, "B" integer NOT NULL REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "_MediaAssetToTag_AB_pkey" PRIMARY KEY ("A", "B"));
CREATE INDEX "_MediaAssetToTag_B_index" ON "_MediaAssetToTag" ("B");

INSERT INTO "StaticPage" ("slug", "version") VALUES ('about', 1), ('privacy', 1), ('correction-policy', 1), ('publication-details', 1);
INSERT INTO "SiteRevision" ("pageSlug", "version", "payload")
SELECT slug, 1, jsonb_build_object('title', title, 'body', '', 'seo', '{}'::jsonb)
FROM (VALUES ('about', 'हमारे बारे में'), ('privacy', 'गोपनीयता नीति'), ('correction-policy', 'सुधार नीति'), ('publication-details', 'प्रकाशन विवरण')) AS pages(slug, title);

INSERT INTO "Collection" ("slug", "label", "type", "order", "emptyText") VALUES
  ('jain-samaj', 'जैन समाज', 'TOPIC', 1, ''),
  ('agrawal-samaj', 'अग्रवाल समाज', 'TOPIC', 2, ''),
  ('vaishya-samaj', 'वैश्य समाज', 'TOPIC', 3, ''),
  ('khandelwal-samaj', 'खंडेलवाल समाज', 'TOPIC', 4, ''),
  ('anya-samaj', 'अन्य समाज', 'TOPIC', 5, ''),
  ('janakpuri', 'जनकपुरी', 'TOPIC', 6, ''),
  ('delhi-police', 'दिल्ली पुलिस की खबरें', 'TOPIC', 7, ''),
  ('jain-krantikari', 'जैन क्रांतिकारी', 'KRANTIKARI', 8, ''),
  ('agrawal-krantikari', 'अग्रवाल क्रांतिकारी', 'KRANTIKARI', 9, ''),
  ('parv-tyohar', 'पर्व एवं त्योहार', 'TOPIC', 10, ''),
  ('lekh-vichar', 'लेख एवं विचार', 'TOPIC', 11, ''),
  ('khel-pratiyogita', 'बच्चों के लिए खेल प्रतियोगिता', 'TOPIC', 12, 'अभी कोई प्रतियोगिता घोषित नहीं है।'),
  ('uplabdhiyan', 'हमारी उपलब्धियां', 'TOPIC', 13, ''),
  ('rashifal', 'राशिफल', 'TOPIC', 14, ''),
  ('vastu', 'वास्तुशास्त्र', 'TOPIC', 15, ''),
  ('recipe', 'स्वाद की दुनिया (रेसिपी)', 'TOPIC', 16, ''),
  ('photo-gallery', 'फोटो गैलरी', 'GALLERY', 17, 'अभी कोई तस्वीर प्रकाशित नहीं हुई है।'),
  ('video-gallery', 'वीडियो गैलरी', 'TOPIC', 18, 'अभी कोई वीडियो प्रकाशित नहीं हुआ है।'),
  ('directory-presentation', 'निर्देशिका भेंट', 'GALLERY', 19, ''),
  ('newspaper-presentation', 'समाचार पत्र भेंट', 'GALLERY', 20, ''),
  ('politicians', 'राजनेता', 'GALLERY', 21, ''),
  ('police-gallery', 'दिल्ली पुलिस', 'GALLERY', 22, ''),
  ('religious-leaders', 'धर्मगुरु', 'GALLERY', 23, ''),
  ('bollywood', 'बॉलीवुड', 'GALLERY', 24, '');
INSERT INTO "_CategoryToCollection" ("A", "B")
SELECT c.id, s.slug FROM "Collection" s JOIN "Category" c ON c.slug = s.slug OR c.name = s.label
  OR (s.slug = 'parv-tyohar' AND c.slug IN ('festivals', 'janmashtami'));
INSERT INTO "_CollectionToCommunity" ("A", "B")
SELECT s.slug, c.id FROM "Collection" s JOIN "Community" c ON c.slug = s.slug OR c.name = s.label;
INSERT INTO "_CollectionToRegion" ("A", "B")
SELECT s.slug, r.id FROM "Collection" s JOIN "Region" r ON r.slug = s.slug OR r.name = s.label;

INSERT INTO "MediaAsset" ("name", "objectName")
SELECT DISTINCT name[1], name[1] FROM "ArticleRevision" r
CROSS JOIN LATERAL regexp_matches(coalesce(r."featuredImage", '') || ' ' || coalesce(r.content, ''),
  '/api/media/([0-9a-f-]{36}\.webp)', 'g') AS matches(name)
UNION
SELECT DISTINCT name[1], name[1] FROM "Article" a
CROSS JOIN LATERAL regexp_matches(coalesce(a."featuredImage", '') || ' ' || coalesce(a.content, ''),
  '/api/media/([0-9a-f-]{36}\.webp)', 'g') AS matches(name);
INSERT INTO "MediaVersion" ("objectName", "assetName") SELECT "objectName", "name" FROM "MediaAsset";

INSERT INTO "SiteDocument" ("key", "version")
SELECT kind, 1 FROM unnest(enum_range(NULL::"SiteKind")) AS defaults(kind);

INSERT INTO "SiteRevision" ("documentKey", "version", "payload", "state", "activateAt")
SELECT kind::"SiteKind", 1, payload,
  CASE WHEN kind = 'publication' THEN 'DRAFT'::"SiteState" ELSE 'LIVE'::"SiteState" END,
  CASE WHEN kind <> 'publication' THEN TIMESTAMP '1970-01-01 00:00:00' END
FROM (VALUES
  ('home', $seed${"blocks":[{"type":"issue","title":"वर्तमान अंक","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":1,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"lead","title":"मुख्य खबरें","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":3,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"latest","title":"ताज़ा खबरें","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"topic","title":"समाज","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":4,"fallback":"latest","collectionSlug":null,"feed":"communities"},{"type":"topic","title":"दिल्ली","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":4,"fallback":"latest","collectionSlug":null,"feed":"regions"},{"type":"events","title":"आगामी कार्यक्रम","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":3,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"archive","title":"पुराने अंक","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"submit","title":"समाचार भेजें","hidden":false,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"picks","title":"चुनी हुई खबरें","hidden":true,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"videos","title":"वीडियो","hidden":true,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"gallery","title":"फोटो गैलरी","hidden":true,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"introduction","title":"हमारे बारे में","hidden":true,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null},{"type":"achievements","title":"हमारी उपलब्धियाँ","hidden":true,"pinnedIds":[],"expiresAt":null,"limit":5,"fallback":"latest","collectionSlug":null,"feed":null}]}$seed$::jsonb),
  ('menus', $seed${"groups":[{"label":"मुख्य","fullOnly":true,"items":[{"label":"होम","href":"/"},{"label":"ताजा खबरें","href":"/articles"},{"label":"कार्यक्रम","href":"/events"}]},{"label":"समाज","items":[{"label":"जैन समाज","href":"/topics/jain-samaj"},{"label":"अग्रवाल समाज","href":"/topics/agrawal-samaj"},{"label":"वैश्य समाज","href":"/topics/vaishya-samaj"},{"label":"खंडेलवाल समाज","href":"/topics/khandelwal-samaj"},{"label":"अन्य समाज","href":"/topics/anya-samaj"}]},{"label":"दिल्ली","items":[{"label":"जनकपुरी","href":"/topics/janakpuri"},{"label":"दिल्ली पुलिस की खबरें","href":"/topics/delhi-police"}]},{"label":"विशेष","items":[{"label":"जैन क्रांतिकारी","href":"/topics/jain-krantikari"},{"label":"अग्रवाल क्रांतिकारी","href":"/topics/agrawal-krantikari"},{"label":"पर्व एवं त्योहार","href":"/topics/parv-tyohar"},{"label":"लेख एवं विचार","href":"/topics/lekh-vichar"},{"label":"बच्चों के लिए खेल प्रतियोगिता","href":"/topics/khel-pratiyogita"},{"label":"हमारी उपलब्धियां","href":"/topics/uplabdhiyan"}]},{"label":"जीवनशैली","items":[{"label":"राशिफल","href":"/topics/rashifal"},{"label":"वास्तुशास्त्र","href":"/topics/vastu"},{"label":"स्वाद की दुनिया (रेसिपी)","href":"/topics/recipe"}]},{"label":"संग्रह","items":[{"label":"मासिक समाचार पत्र","href":"/newspapers"},{"label":"पुराने समाचार पत्र","href":"/archive"},{"label":"फोटो गैलरी","href":"/topics/photo-gallery"},{"label":"वीडियो गैलरी","href":"/topics/video-gallery"},{"label":"निर्देशिका","href":"/directory"}]},{"label":"हमसे जुड़ें","fullOnly":true,"items":[{"label":"हमारे बारे में","href":"/about"},{"label":"समाचार भेजें","href":"/submit"},{"label":"सुधार बताएँ","href":"/correction"},{"label":"विज्ञापन दें","href":"/advertise"},{"label":"संपर्क करें","href":"/contact"},{"label":"संदेश की स्थिति","href":"/submission-status"}]}]}$seed$::jsonb),
  ('footer', $seed${"description":"जैन, अग्रवाल एवं वैश्य समाज और जनकपुरी की खबरों का मासिक समाचार पत्र","groups":[{"label":"अख़बार","items":[{"label":"वर्तमान माह का समाचार पत्र पढ़ें","href":"/digital-paper/current"},{"label":"पुराने समाचार पत्र पढ़ें","href":"/archive"},{"label":"फोटो गैलरी","href":"/topics/photo-gallery"}]},{"label":"हमसे जुड़ें","items":[{"label":"हमारे बारे में","href":"/about"},{"label":"समाचार भेजें","href":"/submit"},{"label":"सुधार बताएँ","href":"/correction"},{"label":"विज्ञापन दें","href":"/advertise"},{"label":"संदेश की स्थिति","href":"/submission-status"}]},{"label":"संपर्क","items":[{"label":"संपर्क करें","href":"/contact"},{"label":"लॉगिन","href":"/login"}]}]}$seed$::jsonb),
  ('notice', $seed${"text":"","start":null,"end":null}$seed$::jsonb),
  ('social', $seed${"links":[]}$seed$::jsonb),
  ('seo', $seed${}$seed$::jsonb),
  ('publication', $seed${"title":"प्रकाशन विवरण","description":"","details":""}$seed$::jsonb)
) AS defaults(kind, payload);

-- Imports and reader conversions also attach legacy WebP images directly to story revisions.
CREATE FUNCTION "register_story_media"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  WITH added AS (
    INSERT INTO "MediaAsset" ("name", "objectName")
    SELECT DISTINCT name[1], name[1]
    FROM regexp_matches(coalesce(NEW."featuredImage", '') || ' ' || coalesce(NEW.content, ''),
      '/api/media/([0-9a-f-]{36}\.webp)(?![[:alnum:]_.])', 'g') AS matches(name)
    WHERE NOT EXISTS (SELECT 1 FROM "MediaVersion" WHERE "objectName" = name[1])
    ON CONFLICT DO NOTHING
    RETURNING "name"
  )
  INSERT INTO "MediaVersion" ("objectName", "assetName") SELECT "name", "name" FROM added;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ArticleRevision_register_media"
AFTER INSERT OR UPDATE OF "featuredImage", "content" ON "ArticleRevision"
FOR EACH ROW EXECUTE FUNCTION "register_story_media"();

CREATE TRIGGER "Article_register_media"
AFTER INSERT OR UPDATE OF "featuredImage", "content" ON "Article"
FOR EACH ROW EXECUTE FUNCTION "register_story_media"();
