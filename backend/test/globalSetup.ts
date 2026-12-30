import { execFileSync } from "node:child_process";
import path from "node:path";
import { CreateBucketCommand } from "@aws-sdk/client-s3";
import { loadTestEnv, WORKERS } from "./env";

const root = path.resolve(__dirname, "..");

// Creates each worker's database and bucket if needed and applies any pending
// real migrations. Nothing is dropped; tests clear their own rows with resetDb().
export default async function setup() {
  for (let worker = 1; worker <= WORKERS; worker++) {
    loadTestEnv(worker);
    execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: root, env: process.env, stdio: "pipe" });
    const { s3Client } = await import("../src/lib/s3");
    await s3Client
      .send(new CreateBucketCommand({ Bucket: process.env.S3_BUCKET_NAME }))
      .catch((error: Error) => {
        if (!/BucketAlready/.test(error.name)) throw error;
      });
  }
}
