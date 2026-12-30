# Jobs: the SQL protocol shared by Node and Python

Table and column names are case sensitive: quote them exactly as written.
Schema: `backend/prisma/schema.prisma`, migration `20261231020000_issues_extraction`.
Node implementation of the same rules: `backend/src/jobs/queue.ts`.

Run `SET TIME ZONE 'UTC'` on every connection. All `timestamp` columns hold UTC without a zone.

## Who handles what

| type | handled by | payload | dedupeKey |
|---|---|---|---|
| `edition.prepare` | Python | `{"fileId": int}` | `edition.prepare:{fileId}` |
| `import.page` | Python (no producer yet) | `{"runId": int, "pageNumber": int}` | `import.page:{runId}:{pageNumber}` |
| `import.assemble` | Python (no producer yet) | `{"runId": int}` | `import.assemble:{runId}` |
| `article.release` | Node | `{"articleId", "revisionId", "publishAt"}` | `article.release:{revisionId}:{publishAt}` |

The two `import.*` payloads are a proposal: no route creates those jobs yet. A worker claims only its own types.

## `"Job"` columns

`id`, `type`, `status` (`QUEUED|RUNNING|SUCCEEDED|DEAD|CANCELLED`), `payload` jsonb, `"dedupeKey"`, `attempts`, `"maxAttempts"`, `"runAfter"`, `"leaseUntil"`, `"leasedBy"`, `"heartbeatAt"`, `"lastError"`, `"createdById"`, `"createdAt"`, `"updatedAt"`, `"finishedAt"`.

The worker writes `status`, `attempts`, `"leaseUntil"`, `"leasedBy"`, `"heartbeatAt"`, `"lastError"`, `"runAfter"`, `"updatedAt"`, `"finishedAt"`. It never inserts jobs.

`"leasedBy"` must be unique per worker process, for example `py-{host}-{pid}-{random}`.

## Reap (run before claiming)

```sql
UPDATE "Job" SET status = 'DEAD', "leasedBy" = NULL, "leaseUntil" = NULL,
  "lastError" = COALESCE("lastError", 'lease expired'), "finishedAt" = now(), "updatedAt" = now()
WHERE status = 'RUNNING' AND "leaseUntil" < now() AND attempts >= "maxAttempts";
```

## Claim (one statement, autocommit)

```sql
WITH next AS (
  SELECT id FROM "Job"
  WHERE type = ANY(%(types)s) AND attempts < "maxAttempts"
    AND ((status = 'QUEUED' AND "runAfter" <= now())
      OR (status = 'RUNNING' AND "leaseUntil" < now()))
  ORDER BY "runAfter", id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE "Job" SET status = 'RUNNING', attempts = attempts + 1, "leasedBy" = %(worker)s,
  "leaseUntil" = now() + interval '120 seconds', "heartbeatAt" = now(), "updatedAt" = now()
FROM next WHERE "Job".id = next.id
RETURNING "Job".*;
```

## Heartbeat (every 30 s, its own autocommit connection)

```sql
UPDATE "Job" SET "leaseUntil" = now() + interval '120 seconds', "heartbeatAt" = now(), "updatedAt" = now()
WHERE id = %(id)s AND "leasedBy" = %(worker)s AND status = 'RUNNING';
```

Zero rows updated means the lease is lost. Stop, and write nothing more.

## The lease-owner check

Every transaction that writes results starts with this and rolls back if it returns no row:

```sql
SELECT id FROM "Job"
WHERE id = %(id)s AND "leasedBy" = %(worker)s AND status = 'RUNNING'
FOR UPDATE;
```

## Complete (same transaction as the last result writes, after the check)

```sql
UPDATE "Job" SET status = 'SUCCEEDED', "leaseUntil" = NULL, "finishedAt" = now(), "updatedAt" = now()
WHERE id = %(id)s AND "leasedBy" = %(worker)s AND status = 'RUNNING';
```

## Fail (backoff 30 s x 2^attempts, DEAD after the last attempt)

For errors worth retrying. A bad input is not a job failure: record it on the file and complete the job.

```sql
UPDATE "Job" SET
  status = (CASE WHEN attempts >= "maxAttempts" THEN 'DEAD' ELSE 'QUEUED' END)::"JobStatus",
  "runAfter" = now() + make_interval(secs => 30 * power(2, attempts)),
  "lastError" = %(error)s, "leasedBy" = NULL, "leaseUntil" = NULL,
  "finishedAt" = CASE WHEN attempts >= "maxAttempts" THEN now() END, "updatedAt" = now()
WHERE id = %(id)s AND "leasedBy" = %(worker)s AND status = 'RUNNING';
```

`"lastError"` must not contain page text, credentials or local paths.

## `edition.prepare {fileId}`

Bucket: `S3_BUCKET_NAME`. Keys:

- source `editions/{editionId}/files/{fileId}/source.pdf`
- preview `editions/{editionId}/files/{fileId}/pages/{n}/preview.jpg`
- thumbnail `editions/{editionId}/files/{fileId}/pages/{n}/thumb.jpg`

`n` starts at 1.

1. `SELECT "editionId", state, sha256, size FROM "EditionFile" WHERE id = %(fileId)s`. If there is no row or `state <> 'CHECKING'`, complete the job and do nothing else.
2. Download the source and preflight it.
3. Record the page count early, so staff see progress (lease check first):
   ```sql
   UPDATE "EditionFile" SET "pageCount" = %(n)s, "updatedAt" = now()
   WHERE id = %(fileId)s AND state = 'CHECKING';
   ```
4. For each page upload both JPEGs, then upsert (lease check first). A page that fails gets `state = 'FAILED'` and the others continue.
   ```sql
   INSERT INTO "EditionPage"
     ("fileId", "pageNumber", "widthPt", "heightPt", rotation, "textContent", "textQuality", state)
   VALUES (%(fileId)s, %(n)s, %(w)s, %(h)s, %(rotation)s, %(text)s, %(quality)s, %(state)s)
   ON CONFLICT ("fileId", "pageNumber") DO UPDATE SET
     "widthPt" = EXCLUDED."widthPt", "heightPt" = EXCLUDED."heightPt", rotation = EXCLUDED.rotation,
     "textContent" = EXCLUDED."textContent", "textQuality" = EXCLUDED."textQuality",
     state = EXCLUDED.state, "updatedAt" = now();
   ```
5. Last transaction: lease check, then this, then Complete.
   ```sql
   UPDATE "EditionFile" SET state = %(state)s, issues = %(issues)s::jsonb, "checkedAt" = now(), "updatedAt" = now()
   WHERE id = %(fileId)s AND state = 'CHECKING';
   ```

| column | values |
|---|---|
| `"EditionFile".state` | `READY` or `REJECTED` (the worker sets nothing else) |
| `"EditionFile".issues` | `[{"code": str, "severity": "error"\|"warning", "message": str, "messageHi": str, "page": int\|null}]`; replace, do not append |
| `"EditionPage".state` | `READY` or `FAILED` (`PENDING` is the default) |
| `"EditionPage"."textContent"` | plain text, **NFC normalised** (search matches it as stored) |
| `"EditionPage"."textQuality"` | free string, or NULL; suggested `TEXT`, `OCR`, `NONE` |
| `"EditionPage"."widthPt"`, `"heightPt"` | points; NULL only for a failed page |

A file is `READY` with warnings when some pages failed, and `REJECTED` when it cannot be used. The page text becomes public only after a person releases the issue.

If the job ends `DEAD`, the worker leaves the file alone. The Node job runner then moves it to `REJECTED` with a `PREPARE_FAILED` issue, and staff can retry, which re-queues the same job row with `attempts = 0`.

## Extraction tables

No routes use these yet. Every column not listed as required has a default.

| table | required on insert | other columns |
|---|---|---|
| `"ImportRun"` | `"editionFileId"` | `state` (`QUEUED|RUNNING|REVIEW_READY|COMPLETED|PARTIAL|CANCELLED|FAILED`), `"engineVersion"`, `"createdById"` |
| `"ImportPage"` | `"runId"`, `"pageNumber"` (unique pair) | `state` (`PENDING|RUNNING|DONE|FAILED`), `error`, `stats` jsonb |
| `"Candidate"` | `"runId"` | `state` (`NEEDS_REVIEW|VERIFIED|DRAFT_CREATED|LINKED|EXCLUDED|SPLIT|MERGED`), `kind` (`STORY|AD|NOTICE|UNCERTAIN`), `title`, `byline`, `confidence`, `flags` jsonb array, `"order"`, `"articleId"`, `"touchedAt"` |
| `"CandidateBlock"` | `"candidateId"`, `"pageNumber"`, `bbox` jsonb | `role` (`HEADLINE|DECK|BYLINE|BODY|CAPTION|IMAGE`), `text`, `source` (`TEXT|OCR|MANUAL`), `confidence`, `"order"` |

`order` is a reserved word: always write `"order"`. Set `"updatedAt" = now()` on every update. A candidate with `"touchedAt"` set was edited by a person and must never be overwritten or deleted.

## Database login for the worker

Suggested grants. Migrations do not create this role; local development uses the owner login.

```sql
GRANT SELECT ON "Job", "Edition", "EditionFile", "EditionPage",
  "ImportRun", "ImportPage", "Candidate", "CandidateBlock" TO azt_worker;
GRANT UPDATE ON "Job" TO azt_worker;
GRANT UPDATE (state, issues, "pageCount", "checkedAt", "updatedAt") ON "EditionFile" TO azt_worker;
GRANT INSERT, UPDATE ON "EditionPage", "ImportRun", "ImportPage", "Candidate", "CandidateBlock" TO azt_worker;
GRANT DELETE ON "CandidateBlock" TO azt_worker;
GRANT USAGE ON SEQUENCE "EditionPage_id_seq", "ImportRun_id_seq", "ImportPage_id_seq",
  "Candidate_id_seq", "CandidateBlock_id_seq" TO azt_worker;
```
