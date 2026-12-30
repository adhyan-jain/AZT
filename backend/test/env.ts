import { readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { assertLocalEnv } from "../src/lib/envGuard";

// .env.test wins over the shell, so tests can never wipe the development DB.
export function loadTestEnv() {
  Object.assign(process.env, dotenv.parse(readFileSync(path.resolve(__dirname, "../.env.test"))));
  assertLocalEnv();
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")) {
    throw new Error("Refusing to run: the test database name must end in _test");
  }
}
