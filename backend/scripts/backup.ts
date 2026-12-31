import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { clock } from "../src/lib/clock";
import { assertLocalEnv } from "../src/lib/envGuard";

function backup() {
  assertLocalEnv();
  process.umask(0o077);
  const record = resolve(process.env.BACKUP_STATUS_FILE ?? "backups/status.json");
  const parent = dirname(record);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const dump = resolve(parent, `azt-${clock.now().toISOString().slice(0, 10)}-${id}.dump`);
  const pending = `${record}.${id}.tmp`;
  try {
    const url = new URL(process.env.DIRECT_URL!);
    const env = {
      PATH: process.env.PATH, PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGSSLMODE: "disable",
    };
    const result = spawnSync("pg_dump", ["--no-password", "--format=custom", "--file", dump], { env, stdio: "ignore" });
    if (result.status !== 0) throw new Error();
    const bytes = statSync(dump).size;
    if (!bytes) throw new Error();
    writeFileSync(pending, JSON.stringify({ finishedAt: clock.now().toISOString(), bytes }), { flag: "wx", mode: 0o600 });
    renameSync(pending, record);
    console.log("Backup recorded.");
  } catch {
    rmSync(dump, { force: true });
    rmSync(pending, { force: true });
    throw new Error();
  }
}

try { backup(); }
catch { console.error("Backup failed."); process.exitCode = 1; }
