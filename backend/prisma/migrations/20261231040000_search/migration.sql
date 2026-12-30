-- Trigram indexes for substring search in any script.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "SearchAlias" (
    "id" SERIAL NOT NULL,
    "term" TEXT NOT NULL,
    "groupKey" TEXT NOT NULL,

    CONSTRAINT "SearchAlias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SearchAlias_term_key" ON "SearchAlias"("term");

-- CreateIndex
CREATE INDEX "SearchAlias_groupKey_idx" ON "SearchAlias"("groupKey");

-- CreateIndex
CREATE INDEX "Article_title_idx" ON "Article" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Article_searchText_idx" ON "Article" USING GIN ("searchText" gin_trgm_ops);

INSERT INTO "SearchAlias" (term, "groupKey") VALUES
  ('अग्रवाल','agarwal'), ('agarwal','agarwal'), ('aggarwal','agarwal'), ('agrawal','agarwal'), ('aggrawal','agarwal'),
  ('जैन','jain'), ('jain','jain'),
  ('गुप्ता','gupta'), ('gupta','gupta'),
  ('बंसल','bansal'), ('bansal','bansal'),
  ('गोयल','goyal'), ('goyal','goyal');
