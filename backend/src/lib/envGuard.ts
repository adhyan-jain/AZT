import { mfaKey } from "./crypto";

export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "production") return;
  const invalid: string[] = [];
  if (env.MFA_REQUIRED === "false") invalid.push("MFA_REQUIRED");
  try {
    mfaKey(env.MFA_ENCRYPTION_KEY ?? "");
  } catch {
    invalid.push("MFA_ENCRYPTION_KEY");
  }
  if (!env.CORS_ORIGIN?.split(",").some((origin) => origin.trim())) invalid.push("CORS_ORIGIN");
  if (!/^\d+$/.test(env.TRUST_PROXY ?? "")) invalid.push("TRUST_PROXY");
  if (invalid.length) throw new Error(invalid.join(", "));
}

// Refuses any database or storage host that is not local. Used by tests, seeds,
// the migration rehearsal and dev startup.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "postgres", "storage"]);

function assertLocalUrl(name: string, value: string, protocols: string[]) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // Never echo the value: it may contain credentials.
    throw new Error(`Refusing to run: ${name} is not a valid URL`);
  }
  const host = url.hostname.toLowerCase();
  if (!protocols.includes(url.protocol)) {
    throw new Error(`Refusing to run: ${name} has protocol "${url.protocol}"`);
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to run: ${name} points at non-local host "${host}"`);
  }
  // libpq-style parameters override the host in the URL.
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    throw new Error(`Refusing to run: ${name} overrides the host in its query string`);
  }
}

export function assertLocalEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to run: NODE_ENV is production");
  }
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    const value = env[name];
    if (!value) throw new Error(`Refusing to run: ${name} is not set`);
    assertLocalUrl(name, value, ["postgresql:", "postgres:"]);
  }
  for (const name of ["S3_ENDPOINT", "S3_PUBLIC_URL", "AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3"]) {
    const value = env[name];
    if (value) assertLocalUrl(name, value, ["http:", "https:"]);
  }
  if (!env.S3_ENDPOINT && (env.S3_BUCKET_NAME || env.AWS_ACCESS_KEY_ID)) {
    throw new Error("Refusing to run: S3 is configured without a local S3_ENDPOINT (would reach AWS)");
  }
}
