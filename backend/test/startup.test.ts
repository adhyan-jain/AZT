import { describe, expect, it } from "vitest";
import { assertProductionEnv } from "@/lib/envGuard";

describe("production startup guard", () => {
  const production = {
    NODE_ENV: "production",
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    CORS_ORIGIN: "https://azt.example.invalid",
    TRUST_PROXY: "1",
  };
  it("requires production settings only at startup", () => {
    expect(() => assertProductionEnv(production)).not.toThrow();
    expect(() => assertProductionEnv({ NODE_ENV: "test", MFA_REQUIRED: "false" })).not.toThrow();
  });

  it.each([
    ["MFA_REQUIRED", "false"],
    ["MFA_ENCRYPTION_KEY", undefined],
    ["MFA_ENCRYPTION_KEY", "invented-invalid-key"],
    ["CORS_ORIGIN", undefined],
    ["CORS_ORIGIN", " , "],
    ["TRUST_PROXY", undefined],
    ["TRUST_PROXY", "true"],
  ])("rejects invalid %s without printing its value", (name, value) => {
    expect(() => assertProductionEnv({ ...production, [name]: value })).toThrow(new Error(name));
  });

  it("reports all invalid variable names together", () => {
    expect(() => assertProductionEnv({ NODE_ENV: "production", MFA_REQUIRED: "false" }))
      .toThrow(new Error("MFA_REQUIRED, MFA_ENCRYPTION_KEY, CORS_ORIGIN, TRUST_PROXY"));
  });
});
