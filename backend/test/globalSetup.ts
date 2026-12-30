import { execFileSync } from "node:child_process";
import path from "node:path";
import { loadTestEnv } from "./env";

const root = path.resolve(__dirname, "..");

// Creates the test database if needed and applies any pending real migrations.
// Nothing is dropped; tests clear their own rows with resetDb().
export default function setup() {
  loadTestEnv();
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: root,
    env: process.env,
    stdio: "pipe",
  });
}
