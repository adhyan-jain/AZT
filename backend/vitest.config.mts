import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vite would otherwise load .env (live credentials) from this folder.
  envDir: false,
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/globalSetup.ts"],
    setupFiles: ["test/setup.ts"],
    maxWorkers: 4, // one database and bucket each, see test/env.ts
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
