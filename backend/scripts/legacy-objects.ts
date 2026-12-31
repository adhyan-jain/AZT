import { sha256 } from "../src/lib/crypto";
import { assertLocalEnv } from "../src/lib/envGuard";
import prisma from "../src/utils/prisma";

async function main() {
  assertLocalEnv();
  const rows = await prisma.$queryRaw<{ relation: string; id: number; field: string; value: string }[]>`
    SELECT 'Edition' relation, id, 'pdfUrl' field, "pdfUrl" value FROM "Edition" WHERE "pdfUrl" IS NOT NULL
    UNION ALL SELECT 'Edition', id, 'coverImage', "coverImage" FROM "Edition" WHERE "coverImage" IS NOT NULL
    UNION ALL SELECT 'DirectoryRelease', id, 'pdfUrl', "pdfUrl" FROM "DirectoryRelease"
    UNION ALL SELECT 'Article', id, 'featuredImage', "featuredImage" FROM "Article" WHERE "featuredImage" IS NOT NULL
    UNION ALL SELECT 'ArticleRevision', id, 'featuredImage', "featuredImage" FROM "ArticleRevision" WHERE "featuredImage" IS NOT NULL
    UNION ALL SELECT 'Article', id, 'content', m.match[1] FROM "Article", LATERAL regexp_matches(content, $re$src=["']([^"']+)["']$re$, 'gi') m(match)
    UNION ALL SELECT 'ArticleRevision', id, 'content', m.match[1] FROM "ArticleRevision", LATERAL regexp_matches(content, $re$src=["']([^"']+)["']$re$, 'gi') m(match)
    ORDER BY relation, id, field`;
  const objects = rows.flatMap(({ relation, id, field, value }) => {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) return [];
      return [{ relation, id, field, origin: url.origin, objectPathDigest: sha256(url.pathname) }];
    } catch {
      return [];
    }
  });
  console.log(JSON.stringify({ total: objects.length, objects }, null, 2));
}
main().catch(() => {
  console.error("Legacy URL inventory failed.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
