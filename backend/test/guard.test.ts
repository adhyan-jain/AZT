import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertLocalEnv } from "@/lib/envGuard";

const root = path.resolve(__dirname, "..");
const local = "postgresql://u:p@127.0.0.1:55432/x";
const remote = "postgresql://someone:s3cret@db.remote.invalid:5432/prod";
const base = { DATABASE_URL: local, DIRECT_URL: local };

describe("local environment guard", () => {
  it.each(["localhost", "127.0.0.1", "postgres"])("accepts %s", (host) => {
    const url = `postgresql://u:p@${host}:5432/x`;
    expect(() => assertLocalEnv({ DATABASE_URL: url, DIRECT_URL: url })).not.toThrow();
  });

  it.each([
    ["remote DATABASE_URL", { DATABASE_URL: remote }],
    ["remote DIRECT_URL", { DIRECT_URL: remote }],
    ["missing DIRECT_URL", { DIRECT_URL: undefined }],
    ["host override", { DATABASE_URL: `${local}?host=db.remote.invalid` }],
    ["look-alike host", { DATABASE_URL: "postgresql://u:p@localhost.remote.invalid/x" }],
    ["local name as user", { DATABASE_URL: "postgresql://localhost:p@db.remote.invalid/x" }],
    ["remote S3 endpoint", { S3_ENDPOINT: "https://s3.remote.invalid" }],
    ["remote public URL", { S3_PUBLIC_URL: "https://cdn.remote.invalid" }],
    ["AWS S3 by default", { S3_BUCKET_NAME: "bucket" }],
    ["production", { NODE_ENV: "production" }],
  ])("refuses %s", (_name, extra) => {
    expect(() => assertLocalEnv({ ...base, ...extra })).toThrow(/Refusing/);
  });

  it("never prints credentials", () => {
    expect(() => assertLocalEnv({ ...base, DATABASE_URL: remote })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("s3cret") }),
    );
  });

  const wrapper = (envFile: string, env: NodeJS.ProcessEnv) =>
    spawnSync(
      "npx",
      ["ts-node", "-r", "tsconfig-paths/register", "scripts/with-local-env.ts", envFile, "node", "-e", "console.log('RAN')"],
      { cwd: root, env: { ...process.env, ...env }, encoding: "utf8" },
    );

  it("wrapper exits non-zero without running the command", () => {
    const refused = wrapper(".env.test", { DATABASE_URL: remote });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('non-local host "db.remote.invalid"');
    expect(refused.stdout).not.toContain("RAN");
    expect(wrapper(".env", {}).status).toBe(1);
    expect(wrapper(".env.test", {}).stdout).toContain("RAN");
  }, 60_000);
});
