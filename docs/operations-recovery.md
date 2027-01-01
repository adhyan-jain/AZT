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
| Session | Password or Google sign-in creates a session. The browser uses a host-only HttpOnly cookie and a CSRF header for writes. Staff sessions have a 12-hour idle limit, reader sessions a three-day one, and all sessions have a seven-day maximum. |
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

## Missed publication and stale jobs

1. Open **System → System Jobs**, then **Status**. The **Publication and Queue** panel shows a regular issue missing for the current editorial window, stories still scheduled more than two minutes after their time, expired job leases, and jobs ready for over two minutes that are still queued. Check the last API and extraction worker heartbeats under **System Health**. The page marks a heartbeat more than five minutes old as stopped.
2. Open the **Dashboard** and check the issue date, approval and upcoming work. If the current issue is missing, confirm that the assigned issue covers the configured start day in Asia/Kolkata and that the prepared PDF and exact cover are approved. Release from the issue desk.
3. For a story, check the original story, its working revision and its approval. Check the queue for **खबर प्रकाशित करें** and review the blocked or failed CMS notice. Fix the reasons in the story desk. Schedule again or release the approved revision. Confirm the public URL and poll the distribution journal from the last checkpoint.
4. If jobs are late, check both worker processes and their local DB and object store access. A running job with an expired lease can be reclaimed by the queue. Inspect dead jobs after the workers come back. For an import, use its existing resume or retry command and review the resulting pages and candidates. A new immutable source file needs a new upload or replacement. Recheck manual corrections before publishing.

The current status view is checked when opened or refreshed. API failures and job-runner failures have JSON log records. Use event name, time and route template to correlate them with system logs and the admin audit view. Keep raw request data and job payloads out of shared logs.

## Production backup and restore

Record the deployed versions, the database backup timestamp, and the object store snapshot or version set together. Back up Postgres, private source and derivative objects, and the configuration needed to use them. Keep credentials and encryption keys under separate restricted access. Provide restore identities only the database and bucket access needed. Set backup frequency, retention and storage location with the owner before launch.

Restore to a separate, empty database and private bucket first. Pause API background jobs and the extraction worker there until storage and DB consistency are confirmed. Check several issue PDFs and page images, one approved story, a withdrawn item, authorized private previews, and a queued job. Compare counts and dates with the backup record and run the same checks after the cutover. Record recovery time and any writes missing since the backup. For a point-in-time restore, discard downstream feed cursors and resync current content before polling again. Revoke and reissue feed tokens if an old backup could restore a revoked token. Keep the previous services available during verification.

## Rollback

For a faulty release, record the affected deployment and timestamp, pause mutation traffic and job runners where necessary, and redeploy the prior compatible application and worker revision. The distribution migration is additive and its tables can stay in place. A rollback to code that predates journaling interrupts the journal. Keep feed readers paused during that interval and require a full sync after journaling resumes.

For an incorrect story, withdraw urgently if needed, then release a corrected, approved revision or restore a previously released revision through the story desk. For an incorrect issue, withdraw it if needed, check the replacement file, approve its exact dates and cover, then release it. Confirm the old public assets are blocked and the revised story or issue is visible. For database corruption, use the backup-and-restore procedure and verify before reopening writes. Avoid rolling back the database solely to remove additive schema objects.
