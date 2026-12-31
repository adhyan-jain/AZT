import { spawnSync } from "node:child_process";
import { statSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { assertLocalEnv } from "../src/lib/envGuard";

export function localPostgres() {
  assertLocalEnv();
  const url = new URL(process.env.DIRECT_URL!);
  const env = {
    PATH: process.env.PATH, PGHOST: url.hostname, PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGSSLMODE: "disable",
  };
  return (command: "pg_dump" | "pg_restore" | "psql" | "createdb" | "dropdb", args: string[], database?: string) => {
    const result = spawnSync(command, ["--no-password", ...args], {
      env: { ...env, PGDATABASE: database ?? env.PGDATABASE }, stdio: "ignore",
    });
    if (result.status !== 0) throw new Error(`${command} failed`);
  };
}

export function restoreBackup(dump: string, database: string) {
  if (!/^azt_restore_[a-z0-9_]{1,40}$/.test(database)) throw new Error("Use a new azt_restore_* database");
  const stat = statSync(dump);
  if (!stat.isFile() || !stat.size || (stat.mode & 0o077)) throw new Error("Use a restricted local backup file");
  const run = localPostgres();
  run("createdb", ["--template=template0", database]);
  const sql = `${dump}.${database}.sql`;
  try {
    // Newer client tools set transaction_timeout, which servers before 17 reject.
    writeFileSync(sql, "", { mode: 0o600, flag: "wx" });
    run("pg_restore", ["--no-owner", "--no-privileges", "--file", sql, "--", dump]);
    writeFileSync(sql, readFileSync(sql, "utf8").replace(/^SET transaction_timeout = 0;$/m, ""));
    run("psql", ["--no-psqlrc", "--set=ON_ERROR_STOP=1", "--single-transaction", "--file", sql], database);
  } catch {
    run("dropdb", [database]);
    throw new Error("Restore failed");
  } finally {
    rmSync(sql, { force: true });
  }
}
