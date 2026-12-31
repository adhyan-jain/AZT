// No .env loading: configuration comes from the process environment only.
// `npm run dev` supplies it through scripts/with-local-env.ts.
import { createApp } from "@/app";
import { mfaKey } from "@/lib/crypto";
import { assertProductionEnv } from "@/lib/envGuard";
import { startJobRunner } from "@/jobs/runner";

assertProductionEnv();
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL");
mfaKey(); // fail at startup, not at the first enrolment

const port = process.env.PORT || 4000;

createApp().listen(port, () => {
  startJobRunner();
  // eslint-disable-next-line no-console
  console.log(`AZT backend running on http://localhost:${port}`);
});
