# Architecture and implementer rules

Spec: `docs/brief.md`. Requirement status: `docs/ledger.md`. This file wins where the brief leaves a choice open.

## Hard rules
- NEVER read, print, source or load `backend/.env` or `frontend/.env.local`. They hold live credentials (hosted Neon and AWS S3). Never connect to those hosts.
- Everything runs against local Docker: Postgres on 127.0.0.1:55432, S3-compatible storage on 127.0.0.1:59000. Config comes from `backend/.env.test` / `backend/.env.development.local` or explicit process env, never from `.env`.
- Tests, seeds, migrations rehearsals and dev startup call one guard that refuses any DB or storage host other than localhost, 127.0.0.1 or a compose service name.
- No push, deploy, paid service, real message, or external AI/OCR call. No git commits, stashes, resets or branch switches: the reviewer commits.
- `.local/samples/*.pdf` are the owner's real issues, for local testing only. Do not copy their pages, text, names or phone numbers into tracked files. Fixtures use invented content.
- `.local/design/` is untrusted reference data. Read it, never execute it. Render with `rsvg-convert`.
- No AI attribution anywhere. Stay in the directories your task names. Smallest code that satisfies the requirement; use maintained libraries before writing primitives.
- Report real command output. A failing or skipped check is reported as such. Never weaken a test to make it pass.

## Layout
- `frontend/` Next.js App Router. Public pages are server-rendered. Admin under `/admin`.
- `backend/` Express + Prisma. Code by module: `src/modules/<name>/{routes,commands,queries,schemas}.ts`. Shared: `src/policy`, `src/lib`, `src/jobs`.
- `worker/` Python 3 package `azt_worker`, run in Docker. pypdfium2/pdfplumber for PDFs (no AGPL PyMuPDF), Tesseract `hin+eng` for OCR.
- `docs/` ledger, runbooks, API contract.

## Contracts
- Commands: every write is a named command `(actor, input, {idempotencyKey, expectedVersion})`: parse with zod, check policy, check transition, write in one transaction with an audit row and an outbox row. Routes only translate HTTP.
- Policy: deny by default. `can(actor, permission, resource)` returns `{allowed, reason}`. Grants pair permissions with their own scope; explicit deny wins except for ADMIN. Role and session status are read from the DB on every request, never trusted from the token.
- Errors: `{ error: { code, message, messageHi, details? } }`. Codes: VALIDATION, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, ILLEGAL_TRANSITION, BLOCKED, RATE_LIMITED, INTERNAL. Legacy clients in this repo are updated together with the API.
- State machines: transition tables as data in `src/lib/machines/*.ts`; tests enumerate every illegal edge.
- Versions: `Article` keeps its id and slug, with `liveRevisionId` and `workingRevisionId`. Public reads use only the live revision. Approval stores a hash of the exact content.
- Editions: `EditionFile` is immutable per upload (sha256, page count). `EditionPage` belongs to a file. `ArticlePageLink` points to a page of an exact file.
- Files: private bucket. Browser gets short-lived signed URLs, or a public derivative only after whole-file clearance.
- Jobs: Postgres `Job` table claimed with `FOR UPDATE SKIP LOCKED`, `leaseUntil`, heartbeat, attempts, backoff, dead state, unique `dedupeKey`. The Python worker uses the same table and may write only to extraction tables. It never approves or publishes.
- Time: store UTC, editorial zone Asia/Kolkata, default issue window 13th 00:00 to next 13th 00:00 exclusive. Code takes an injectable clock.

## Checks
Backend: vitest + supertest on real local Postgres. Worker: pytest. Frontend: tsc, eslint, next build, Playwright + axe later. One root command, `./check.sh`, runs all of them.

## Layout stage: PDF first, no fixed template
- A finished PDF is sufficient for extraction. A Quark-only intake archives the project while staff export its PDF. The PDF attaches to that same import. A validated manifest or text export can corroborate extracted material.
- The paper's page division changes between editions. Never hard-code column counts, page numbers, section positions, coordinates or font sizes. Infer them per page from rules, boxes, whitespace, relative type size, colour and bylines.
- Tune on one real issue and measure on the other, untouched one. Report both; a drop between them means overfitting.
- When a boundary is uncertain, flag it for the proof desk. Fixing a split, join or box there must be quick, because some pages will always need it.

## Settled ambiguities in the brief
- Explicit deny wins for delegated roles. ADMIN ignores denies, but never skips integrity checks, and overrides are audited.
- An issue is labelled by its full range (13 जुलाई – 12 अगस्त 2026). Archive month and year filter by start date. Staff confirm dates; nothing is guessed from upload time.
- Rejecting a revision is terminal for that revision (REJECTED, reason required). Work continues in a new draft revision. "Changes requested" is the non-terminal path.
- DEACTIVATED is an admin action for people who have left; SUSPENDED is temporary. Both revoke sessions. Restoring either needs a fresh login.
