/**
 * Migration rehearsal. Twice, from scratch: build a database with only the
 * legacy migrations, fill it with invented Hindi rows, apply the new migrations
 * and prove that no legacy row, id, slug or value changed.
 * Only creates and drops databases named azt_rehearsal_* on the local server.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client";
import { assertLocalEnv } from "../src/lib/envGuard";
import { localPostgres, restoreBackup } from "./local-postgres";
import { allowedActions } from "../src/policy";

/** First migration that is not part of the legacy schema. */
const FIRST_NEW = "20261231000000_identity_operations";
const HARDENING = "20261231210000_hardening";
const root = path.resolve(__dirname, "..");
const migrations = path.join(root, "prisma", "migrations");
const schema = path.join(root, "prisma", "schema.prisma");

const prisma = (url: string, args: string[]) =>
  execFileSync("npx", ["prisma", ...args], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: "pipe",
  }).toString();

/** A throwaway prisma folder holding only the legacy migrations. */
function schemaBefore(migration: string): { dir: string; schema: string } {
  const dir = mkdtempSync(path.join(root, "prisma", ".azt-legacy-"));
  cpSync(schema, path.join(dir, "schema.prisma"));
  for (const name of readdirSync(migrations)) {
    if (name < migration || name === "migration_lock.toml") {
      cpSync(path.join(migrations, name), path.join(dir, "migrations", name), { recursive: true });
    }
  }
  return { dir, schema: path.join(dir, "schema.prisma") };
}

const at = "'2026-07-01 10:00:00'";
const SEED = [
  `INSERT INTO "User" (email, name, "passwordHash", "googleId", role, "createdAt") VALUES
    ('sampadak@example.invalid', 'काल्पनिक संपादक', 'invented-hash', NULL, 'ADMIN', ${at}),
    ('pathak@example.invalid', 'काल्पनिक पाठक', 'invented-hash', NULL, 'VIEWER', ${at}),
    ('gone@example.invalid', 'हटाया गया', NULL, NULL, 'VIEWER', ${at}),
    ('google@example.invalid', NULL, NULL, 'invented-google-id', 'VIEWER', ${at})`,
  `DELETE FROM "User" WHERE email = 'gone@example.invalid'`,
  `INSERT INTO "Edition" (title, slug, "startDate", "endDate", "pdfUrl", "coverImage", description, "createdAt") VALUES
    ('परीक्षण अंक एक', 'parikshan-ank-1', ${at}, ${at}, 'http://127.0.0.1:59000/x/1.pdf', NULL, 'काल्पनिक विवरण', ${at}),
    ('परीक्षण अंक दो', 'परीक्षण-अंक-2', NULL, NULL, NULL, NULL, NULL, ${at})`,
  `INSERT INTO "Article" (title, slug, excerpt, content, "pdfPageNumber", "isPublished", "isHighlighted", standalone, author, score, "editionId", "createdAt", "updatedAt") VALUES
    ('गाँव में नया पुस्तकालय', 'ganv-pustakalay', 'सार', E'पहली पंक्ति\\nदूसरी पंक्ति — क्षत्रिय, श्रृंखला', 3, true, true, false, 'काल्पनिक लेखक', 7, (SELECT min(id) FROM "Edition"), ${at}, ${at}),
    ('अधूरा मसौदा', 'अधूरा-मसौदा', NULL, NULL, 9, false, false, false, NULL, 0, (SELECT max(id) FROM "Edition"), ${at}, ${at}),
    ('स्वतंत्र लेख', 'swatantra-lekh', '', 'विषय', NULL, true, false, true, NULL, -1, NULL, ${at}, ${at})`,
  `INSERT INTO "Region" (name, slug) VALUES ('उत्तर क्षेत्र', 'uttar'), ('दक्षिण क्षेत्र', 'dakshin')`,
  `INSERT INTO "Community" (name, slug) VALUES ('काल्पनिक समाज', 'samaj')`,
  `INSERT INTO "Category" (name, slug) VALUES ('शिक्षा', 'shiksha')`,
  `INSERT INTO "ArticleRegion" ("articleId", "regionId") SELECT a.id, r.id FROM "Article" a, "Region" r WHERE a."isPublished"`,
  `INSERT INTO "ArticleCommunity" ("articleId", "communityId") SELECT a.id, c.id FROM "Article" a, "Community" c`,
  `INSERT INTO "ArticleCategory" ("articleId", "categoryId") SELECT a.id, c.id FROM "Article" a, "Category" c`,
  `INSERT INTO "DirectoryRelease" (title, slug, description, "releaseDate", "pdfUrl", "createdAt") VALUES
    ('निर्देशिका', 'nirdeshika', 'काल्पनिक', ${at}, 'http://127.0.0.1:59000/x/d.pdf', ${at})`,
];

type Columns = Record<string, string[]>;

async function legacyColumns(db: PrismaClient): Promise<Columns> {
  const rows = await db.$queryRaw<{ table_name: string; column_name: string }[]>`
    SELECT table_name::text, column_name::text FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'
    ORDER BY table_name, ordinal_position`;
  const columns: Columns = {};
  for (const row of rows) (columns[row.table_name] ??= []).push(row.column_name);
  return columns;
}

/** Counts, ids, slugs and a checksum over every legacy column of every table. */
async function snapshot(db: PrismaClient, columns: Columns) {
  const result: Record<string, unknown> = {};
  for (const [table, names] of Object.entries(columns)) {
    const list = names.map((n) => `"${n}"`).join(", ");
    const ids = names.includes("id") ? `array_agg(id ORDER BY id)` : "NULL";
    const slugs = names.includes("slug") ? `array_agg(slug ORDER BY slug)` : "NULL";
    const [row] = await db.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT count(*)::int AS count, ${ids} AS ids, ${slugs} AS slugs,
         md5(string_agg(row_to_json(t)::text, '|' ORDER BY row_to_json(t)::text)) AS checksum
       FROM (SELECT ${list} FROM "${table}") t`,
    );
    result[table] = row;
  }
  return result;
}

async function rehearse(serverUrl: string, run: number) {
  const name = `azt_rehearsal_${process.pid}_${run}`;
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const server = new PrismaClient({ datasourceUrl: serverUrl });
  await server.$executeRawUnsafe(`CREATE DATABASE ${name}`);
  const legacy = schemaBefore(FIRST_NEW);
  const beforeHardening = schemaBefore(HARDENING);
  const db = new PrismaClient({ datasourceUrl: url.href });
  try {
    prisma(url.href, ["migrate", "deploy", "--schema", legacy.schema]);
    for (const statement of SEED) await db.$executeRawUnsafe(statement);
    const columns = await legacyColumns(db);
    assert.ok(!columns.User.includes("status"), "legacy database already has new columns");
    const before = await snapshot(db, columns);
    const dump = path.join(legacy.dir, "before.dump");
    const restoreName = `azt_restore_rehearsal_${process.pid}_${run}`;
    localPostgres()("pg_dump", ["--format=custom", "--file", dump], name);
    restoreBackup(dump, restoreName);
    const restoredUrl = new URL(serverUrl);
    restoredUrl.pathname = `/${restoreName}`;
    const restored = new PrismaClient({ datasourceUrl: restoredUrl.href });
    try {
      assert.deepEqual(await snapshot(restored, columns), before);
    } finally {
      await restored.$disconnect();
      localPostgres()("dropdb", [restoreName]);
    }

    // Close pooled connections so no cached plan survives the schema change.
    await db.$disconnect();
    prisma(url.href, ["migrate", "deploy", "--schema", beforeHardening.schema]);
    const edition = await db.$queryRaw<{ id: number }[]>`SELECT id FROM "Edition" WHERE slug = 'parikshan-ank-1'`;
    const [file] = await db.$queryRaw<{ id: number }[]>`
      INSERT INTO "EditionFile" ("editionId", name, size, state, "updatedAt")
      VALUES (${edition[0].id}, 'fixture.pdf', 500, 'READY', ${new Date("2026-07-01")}) RETURNING id`;
    await db.$executeRaw`INSERT INTO "EditionPage" ("fileId", "pageNumber", state) VALUES (${file.id}, 3, 'READY')`;
    await db.$executeRaw`UPDATE "Edition" SET "liveFileId" = ${file.id} WHERE id = ${edition[0].id}`;
    await db.$disconnect();
    prisma(url.href, ["migrate", "deploy"]);
    // The directory migration adds this one locality; nothing else in a legacy table may differ.
    assert.equal((await db.region.deleteMany({ where: { slug: "janakpuri" } })).count, 1);
    const after = await snapshot(db, columns);
    assert.deepEqual(after, before);

    const users = await db.user.findMany({ include: { grants: true }, orderBy: { id: "asc" } });
    for (const user of users) {
      assert.equal(user.status, "ACTIVE");
      assert.ok(user.emailVerifiedAt, "existing user was not backfilled as verified");
      assert.equal(user.grants.length, 0);
      const actions = allowedActions({ type: "user", ...user, mfaPending: false });
      const allowed = actions.filter((a) => a.allowed).map((a) => a.action);
      if (user.role === "ADMIN") assert.equal(allowed.length, actions.length, "admin lost access");
      else assert.ok(!allowed.some((a) => a.startsWith("draft.") || a.startsWith("publication.")));
    }

    const editions = await db.edition.findMany();
    for (const edition of editions) {
      assert.equal(edition.publication, edition.pdfUrl ? "LIVE" : "UNRELEASED", `edition ${edition.id}`);
    }
    assert.ok(editions.some((e) => e.publication === "LIVE"), "seed has no legacy issue with a PDF");

    const articles = await db.article.findMany({ include: { revisions: true, pageLinks: true } });
    for (const article of articles) {
      assert.equal(article.revisions.length, 1, `article ${article.id}`);
      const [revision] = article.revisions;
      assert.equal(revision.state, article.isPublished ? "RELEASED" : "DRAFT");
      assert.equal(article.publication, article.isPublished ? "LIVE" : "UNRELEASED");
      assert.equal(article.workingRevisionId, revision.id);
      assert.equal(article.liveRevisionId, article.isPublished ? revision.id : null);
      assert.equal(revision.content, article.content);
    }
    assert.ok(articles.some((a) => a.publication === "LIVE") && articles.some((a) => a.publication !== "LIVE"));

    const backfilled = articles.find(({ slug }) => slug === "ganv-pustakalay")!;
    assert.equal(backfilled.pageLinks.length, 1);
    assert.equal(backfilled.pageLinks[0].editionFileId, file.id);
    assert.equal(backfilled.pageLinks[0].pageNumber, 3);
    assert.equal(backfilled.pageLinks[0].verified, false);
    const reverseMapping = articles.map(({ id, slug, pdfPageNumber, editionId, workingRevisionId, pageLinks }) => ({
      articleId: id, slug, legacyEditionId: editionId, legacyPageNumber: pdfPageNumber, revisionId: workingRevisionId,
      sources: pageLinks.map(({ editionFileId, pageNumber }) => ({ editionFileId, pageNumber })),
    }));
    const missingSources = await db.article.findMany({
      where: { pdfPageNumber: { gt: 0 }, pageLinks: { none: {} } },
      select: { id: true, editionId: true, pdfPageNumber: true },
    });
    assert.deepEqual(missingSources.map(({ pdfPageNumber }) => pdfPageNumber), [9]);
    console.log(JSON.stringify({ run, reverseMapping, missingSources }));

    // The migrated database must match schema.prisma exactly.
    prisma(url.href, ["migrate", "diff", "--from-url", url.href, "--to-schema-datamodel", schema, "--exit-code"]);

    for (const [table, row] of Object.entries(after)) {
      const { count, checksum } = row as { count: number; checksum: string };
      console.log(`run ${run}: ${table.padEnd(18)} rows=${count} md5=${checksum}`);
    }
    return after;
  } finally {
    await db.$disconnect();
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await server.$disconnect();
    rmSync(legacy.dir, { recursive: true, force: true });
    rmSync(beforeHardening.dir, { recursive: true, force: true });
  }
}

async function main() {
  assertLocalEnv(process.env);
  process.umask(0o077);
  const serverUrl = process.env.DATABASE_URL!;
  const first = await rehearse(serverUrl, 1);
  const second = await rehearse(serverUrl, 2);
  assert.deepEqual(second, first);
  console.log("Migration rehearsal passed twice: legacy rows, ids, slugs and checksums unchanged.");
}

main().catch(() => {
  console.error("Migration or restore rehearsal failed.");
  process.exit(1);
});
