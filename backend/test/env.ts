import { readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { assertLocalEnv } from "../src/lib/envGuard";

export const WORKERS = 4;

// .env.test wins over the shell, so tests can never wipe the development DB.
// Each vitest worker gets its own database and bucket (ids repeat across
// databases, so storage keys would collide in a shared bucket).
export function loadTestEnv(worker = Number(process.env.VITEST_POOL_ID ?? 1)) {
  Object.assign(process.env, dotenv.parse(readFileSync(path.resolve(__dirname, "../.env.test"))));
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    process.env[name] = process.env[name]!.replace(/_test($|\?)/, `_w${worker}_test$1`);
    const url = new URL(process.env[name]!);
    // Throwaway data: waiting for every commit to reach the disk tripled the run time.
    url.searchParams.set("options", "-c synchronous_commit=off");
    process.env[name] = url.toString().replace(/\+/g, "%20");
  }
  for (const name of ["S3_BUCKET_NAME", "S3_PUBLIC_URL"]) process.env[name] += `-${worker}`;
  assertLocalEnv();
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")) {
    throw new Error("Refusing to run: the test database name must end in _test");
  }
}
