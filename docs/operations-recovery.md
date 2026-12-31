# Operations recovery

## Jobs

Open the job queue in the CMS. A dead job shows the work type, attempt count and a safe error summary. To retry or cancel it, enter its job number. Retrying clears the attempt count and requeues the same job. Check the affected issue, story or import after the job finishes. For a blocked scheduled release, review the item in its original desk and schedule it again after resolving the blocker.

From `backend/`, run `npm run jobs:inspect -- RUNNING -` to inspect current work. The optional arguments are state, kind and the last job ID from the previous page. Use `-` to skip an argument. The report includes expired leases, schedules more than five minutes late and scheduled records with no active job. The API also reports these counts in Operations and emits `jobs.check.overdue` while a problem persists.

Run `npm run imports:replay -- <run-id> --retry-failed` to use the existing retry command with a live local staff session supplied on stdin. Use an account that can run extraction on the issue. Enter the session through a private input stream and keep it out of command arguments, terminal history and shared logs.

Run `npm run --silent workflows:report` for the role and action matrix and Mermaid diagrams generated from the backend transition tables.

## Privacy Retention

| API process setting | Default | Starts after |
|---|---:|---|
| `SUBMISSION_RETENTION_DAYS` | 90 days | Last activity on a closed submission |
| `EVENT_ENTRY_RETENTION_DAYS` | 180 days | Event end and last event update for completed or cancelled events |
| `MINOR_ENTRY_RETENTION_DAYS` | 30 days | Event end and last event update for completed or cancelled events |

Each setting accepts 1 to 3,650 days. Check the counts in Operations or call `GET /api/admin/operations/retention` as an admin before changing a period. The daily job removes eligible personal fields and private threads, blocks access to attachments immediately, and queues attachment erasure. Entry redaction removes public results and clears photos that show the entrant. Drafts already created from submissions follow the editorial workflow.

Registration records capture separate purposes for the results and photo permissions, with the accepted version, consent time, expiry and revocation. The registration policy and guardian consent require a new check before anything about a minor appears in public results. Directory listings use a field allowlist and retain the purpose, staff evidence, expiry and withdrawal of their consent.

## Authentication Inventory

| Credential | Use and lifetime |
|---|---|
| Session | Password or Google sign-in creates a session. The browser uses a host-only HttpOnly cookie and a CSRF header for writes. Staff sessions have a 12-hour idle limit and all sessions have a seven-day maximum. |
| MFA | A staff session uses a confirmed authenticator or a single-use recovery code. Sensitive account changes also require recent sign-in or reauthentication. |
| Invitation | Seven-day, one-time staff grant. Redemption checks the current inviter's delegation rights. |
| Password recovery | A different admin issues a 30-minute, one-time link for an active password account. Successful redemption revokes sessions and keeps MFA enrollment. |
| Issue preview | A five-minute ticket binds the staff session, issue file and requested asset. Delivery checks present permissions. |
| Reader receipt | Submission and entry receipts use a reference and a one-time-displayed follow-up code. Redaction removes receipt access. |

## Back up and restore locally

Run `npm run backup:local` from `backend/` with the local development environment and PostgreSQL client installed. The script writes a restricted custom-format PostgreSQL dump and replaces the small status JSON after the dump succeeds. Both are under `backend/backups/` by default. Set `BACKUP_STATUS_FILE` on the API and backup runner if they share the record through a different mounted directory. The CMS shows the recorded time and size. The record contains no dump path or credentials.

Keep a separate protected copy of the object store alongside the database dump. Restore a restricted dump with `npm run restore:local -- <dump-file> azt_restore_review` from `backend/`. The target must be a new local database. Restore the matching objects into a separate local bucket. Verify an issue and its page images, a published story, private CMS access and the job queue before using the recovered copy.

Run `npm run rehearse` before applying migrations. It creates disposable fixture databases, takes and restores a pre-migration dump, compares legacy counts and checksums, and applies migrations and checks schema parity. The report maps revisions back to their original article IDs and lists known print page numbers that lack an exact source. Back up the local source before applying the additive migrations to a copy. If verification fails, retain the source and point the earlier local app at the restored database and matching object backup.

`npm run objects:legacy` inventories still-referenced absolute object URLs by table, row, field, origin and a digest of the path. Use it for legacy withdrawal follow-up. The inventory is read-only and omits URL credentials, query strings and fragments.

## Browser Accessibility Checks

From `frontend/`, run `npm run axe:check -- / /search /submit` with `AXE_BROWSER` set to a Chromium executable and `AXE_URL` pointing to the local site. For admin routes, pass a local session via `AXE_STAFF_SESSION` and list pages that the account can access. The script runs axe at a desktop width and half that width with reduced motion, and reports undersized controls and horizontal overflow. Walk the corresponding workflows with keyboard only and with the browser set to 200% zoom.
