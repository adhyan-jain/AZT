# Operations recovery

## Jobs

Open the job queue in the CMS. A dead job shows the work type, attempt count and a safe error summary. To retry or cancel it, enter its job number. Retrying clears the attempt count and requeues the same job. Check the affected issue, story or import after the job finishes. For a blocked scheduled release, review the item in its original desk and schedule it again after resolving the blocker.

## Back up and restore locally

Run `npm run backup:local` from `backend/` with the local development environment and PostgreSQL client installed. The script writes a restricted custom-format PostgreSQL dump and replaces the small status JSON after the dump succeeds. Both are under `backend/backups/` by default. Set `BACKUP_STATUS_FILE` on the API and backup runner if they share the record through a different mounted directory. The CMS shows the recorded time and size. The record contains no dump path or credentials.

Keep a separate protected copy of the object store alongside the database dump. The script covers Postgres. To rehearse recovery, restore the dump with `pg_restore --exit-on-error` into a new, empty database on the local PostgreSQL instance. Restore the matching objects into a separate local bucket. Point a local API and worker at the restored database and bucket. Verify an issue and its page images, a published story, private CMS access and the job queue before using the recovered copy. Keep the original database and bucket available until verification finishes.
