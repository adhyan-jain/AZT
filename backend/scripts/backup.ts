import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { clock } from "../src/lib/clock";
import { localPostgres } from "./local-postgres";

function backup() {
  const run = localPostgres();
  process.umask(0o077);
  const record = resolve(process.env.BACKUP_STATUS_FILE ?? "backups/status.json");
  const parent = dirname(record);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const dump = resolve(parent, `azt-${clock.now().toISOString().slice(0, 10)}-${id}.dump`);
  const pending = `${record}.${id}.tmp`;
  try {
    run("pg_dump", ["--format=custom", "--file", dump]);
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
