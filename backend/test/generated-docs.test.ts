import { expect, it } from "vitest";
import { generatedFiles, staleFiles } from "../scripts/generate-docs";

it("keeps the checked-in API, state machines and role matrix current", () => {
  expect(staleFiles()).toEqual([]);
});

it("detects changed or missing generated files", () => {
  const files = generatedFiles();
  expect(staleFiles((name) => {
    if (name === "openapi.json") return files[name] + " ";
    if (name === "client.ts") return undefined;
    return files[name as keyof typeof files];
  })).toEqual(["openapi.json", "client.ts"]);
});
