import path from "node:path";
import { defineConfig } from "prisma/config";

// The presence of this file stops the Prisma CLI from auto-loading `.env`
// (which holds live credentials). Env comes from the calling process only.
export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
});
