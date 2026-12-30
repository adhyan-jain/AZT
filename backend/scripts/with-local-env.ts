/**
 * Usage: ts-node scripts/with-local-env.ts <env-file> <command> [args...]
 * Loads a local env file (process env wins), runs the guard, then the command.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { assertLocalEnv } from "../src/lib/envGuard";

const [envFile, command, ...args] = process.argv.slice(2);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!envFile || !command) fail("Usage: with-local-env <env-file> <command> [args...]");
if (path.basename(envFile) === ".env") fail("Refusing to load .env: it holds live credentials");

const env: NodeJS.ProcessEnv = {
  ...(existsSync(envFile) ? dotenv.parse(readFileSync(envFile)) : {}),
  ...process.env,
};
try {
  assertLocalEnv(env);
} catch (err) {
  fail((err as Error).message);
}
const result = spawnSync(command, args, { stdio: "inherit", env });
process.exit(result.status ?? 1);
