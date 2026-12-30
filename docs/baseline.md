# Baseline (before changes)

## Backend

Recorded 2026-12-31 on branch `revamp/cms-pipeline` at `4219266`, before any backend source change. Node 25.8.0, npm 11.18.0. Run with dummy local `DATABASE_URL`/`DIRECT_URL`, with `backend/.env` masked so nothing could read it.

| Check | Result |
| --- | --- |
| `npm install` | OK, 301 packages. `postinstall` ran `prisma generate` |
| `npx tsc --noEmit` (`src/`) | exit 0 |
| `tsc --noEmit` on `scripts/*.ts` | exit 0 |
| `npm run build` | exit 0. Prisma printed "Environment variables loaded from .env" (the read was blocked by the mask): Prisma auto-loads `backend/.env` |
| Tests | none exist |
| Lint | no lint script |
| `npm audit --omit=dev` | 8 findings: 1 critical (`proxy-addr`), 5 high (`body-parser`, Prisma CLI chain), 2 moderate |
