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
    fileParallelism: false, // one shared database
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
