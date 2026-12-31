import { resolve } from "node:path";
import { restoreBackup } from "./local-postgres";

const [file, database, ...extra] = process.argv.slice(2);
try {
  if (!file || !database || extra.length) throw new Error();
  restoreBackup(resolve(file), database);
  console.log("Restored to the new local database.");
} catch {
  console.error("Restore failed. Supply a restricted dump and a new azt_restore_* database name.");
  process.exitCode = 1;
}
