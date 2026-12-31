# Jobs: the SQL protocol shared by Node and Python

Table and column names are case sensitive: quote them exactly as written.
Schema: `backend/prisma/schema.prisma`, migration `20261231020000_issues_extraction`.
Node implementation of the same rules: `backend/src/jobs/queue.ts`.

Run `SET TIME ZONE 'UTC'` on every connection. All `timestamp` columns hold UTC without a zone.

## Who handles what

| type | handled by | payload | dedupeKey |
|---|---|---|---|
| `edition.prepare` | Python | `{"fileId": int}` | `edition.prepare:{fileId}` |
| `import.page` | Python | `{"runId": int, "pageNumber": int}` | `import.page:{runId}:{pageNumber}` |
| `import.assemble` | Python | `{"runId": int}` | `import.assemble:{runId}` |
| `article.release` | Node | `{"articleId", "revisionId", "publishAt"}` | `article.release:{revisionId}:{publishAt}` |

Node inserts `import.page` (start and retry of a run). The worker inserts `import.assemble`. A worker claims only its own types.

## `"Job"` columns

`id`, `type`, `status` (`QUEUED|RUNNING|SUCCEEDED|DEAD|CANCELLED`), `payload` jsonb, `"dedupeKey"`, `attempts`, `"maxAttempts"`, `"runAfter"`, `"leaseUntil"`, `"leasedBy"`, `"heartbeatAt"`, `"lastError"`, `"createdById"`, `"createdAt"`, `"updatedAt"`, `"finishedAt"`.

The worker writes `status`, `attempts`, `"leaseUntil"`, `"leasedBy"`, `"heartbeatAt"`, `"lastError"`, `"runAfter"`, `"updatedAt"`, `"finishedAt"`. The only job it inserts is `import.assemble` (below).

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

- private source `editions/{editionId}/files/{fileId}/source.{pdf,quark,zip,txt}`
- public derivative `editions/{editionId}/files/{fileId}/public.pdf`, served after release
- preview `editions/{editionId}/files/{fileId}/pages/{n}/preview.jpg`
- thumbnail `editions/{editionId}/files/{fileId}/pages/{n}/thumb.jpg`

`n` starts at 1.

1. `SELECT "editionId", state, sha256, size FROM "EditionFile" WHERE id = %(fileId)s`. If there is no row or `state <> 'CHECKING'`, complete the job and do nothing else.
2. Download to a private work directory, verify the size, signature and checksum and run the configured scan. Validate and unpack a bundle in quarantine. A validated Quark file starts a waiting import. A validated TXT file is archived as supporting evidence.
3. Record the page count early, so staff see progress (lease check first):
   ```sql
   UPDATE "EditionFile" SET "pageCount" = %(n)s, validation = 'VALIDATED', "updatedAt" = now()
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
5. Generate the separate PDF derivative and record its checksum. The final transaction checks the lease and moves the file to ready, starts or continues its import, and completes the job.
   ```sql
   UPDATE "EditionFile" SET state = %(state)s, issues = %(issues)s::jsonb, "checkedAt" = now(), "updatedAt" = now()
   WHERE id = %(fileId)s AND state = 'CHECKING';
   ```

| column | values |
|---|---|
| `"EditionFile".state` | `READY`, `REJECTED`, `NEEDS_EXPORT` or `ARCHIVED` |
| `"EditionFile".issues` | `[{"code": str, "severity": "error"\|"warning", "message": str, "messageHi": str, "page": int\|null}]`; replace, do not append |
| `"EditionPage".state` | `READY` or `FAILED` (`PENDING` is the default) |
| `"EditionPage"."textContent"` | plain text, **NFC normalised** (search matches it as stored) |
| `"EditionPage"."textQuality"` | free string, or NULL; suggested `TEXT`, `OCR`, `NONE` |
| `"EditionPage"."widthPt"`, `"heightPt"` | points; NULL only for a failed page |

A file is `READY` with warnings when some pages failed, and `REJECTED` when it cannot be used. The page text becomes public only after a person releases the issue.

If the job ends `DEAD`, the worker leaves the file alone. The Node job runner then moves it to `REJECTED` with a `PREPARE_FAILED` issue, and staff can retry, which re-queues the same job row with `attempts = 0`.

## Extraction runs

One run has one `import.page` job per page, then one `import.assemble` job. The source PDF is
`editions/{editionId}/files/{fileId}/source.pdf` of the run's `"editionFileId"`.

**Lock the run row** (`SELECT state FROM "ImportRun" WHERE id = %(runId)s FOR UPDATE`) in every
transaction that writes, after the lease-owner check. Node takes the same lock to cancel, retry and
edit candidates. If the state is not `QUEUED` or `RUNNING`, write nothing and complete the job.

### Picture crops

For every `IMAGE` block the worker stores a JPEG crop, longest side at most 1600 px, at

```
derived/imports/{runId}/images/{pageNumber}/{a}-{b}-{c}-{d}.jpg
```

`a`..`d` are the block's `bbox` values `x0, y0, x1, y1`, each as `Math.round(v * 100000)` (`bbox` has 5
decimals, so both sides get the same integers). Node copies the crop into `media/` when it drafts the
story; a missing or unreadable crop only adds to the draft's `missingImages`.

### `import.page {runId, pageNumber}`

1. First transaction: lease check, lock the run, then
   ```sql
   UPDATE "ImportRun" SET state = 'RUNNING', "updatedAt" = now() WHERE id = %(runId)s AND state = 'QUEUED';
   UPDATE "ImportPage" SET state = 'RUNNING', "updatedAt" = now()
   WHERE "runId" = %(runId)s AND "pageNumber" = %(n)s AND state IN ('PENDING', 'RUNNING');
   ```
   No row updated by the second statement: complete the job and stop.
2. Read the page outside any transaction. Keep the result where `import.assemble` can find it
   (`"ImportPage".stats`, or the `derived/` prefix of the bucket).
3. Last transaction: lease check, lock the run, set the page `DONE` or `FAILED` (with `error`, a code
   with no page text), then, if no page of the run is `PENDING` or `RUNNING`, insert the next job;
   then Complete. The lock is what stops two last pages from each thinking the other is unfinished.
   ```sql
   INSERT INTO "Job" (type, "dedupeKey", payload)
   VALUES ('import.assemble', 'import.assemble:' || %(runId)s::text, jsonb_build_object('runId', %(runId)s::int))
   ON CONFLICT ("dedupeKey") DO UPDATE SET
     status = 'QUEUED', payload = EXCLUDED.payload, attempts = 0, "runAfter" = now(),
     "leasedBy" = NULL, "leaseUntil" = NULL, "heartbeatAt" = NULL, "lastError" = NULL,
     "finishedAt" = NULL, "updatedAt" = now()
   WHERE "Job".status <> 'RUNNING' OR "Job"."leaseUntil" < now();
   ```
   It must be an upsert: after a retry the row from the first assembly is still there.

A bad page is not a job failure: mark it `FAILED` and complete. For errors worth retrying, use Fail and
leave the page as it is.

### `import.assemble {runId}`

Last transaction: lease check, lock the run, write the candidates and blocks, then set the run state and
`"engineVersion"`, then Complete. State is `PARTIAL` if any page is `FAILED` (even all of them), else
`REVIEW_READY`. If the state is still `QUEUED` (a retried run), treat it as `RUNNING`. If a page is
still `PENDING` or `RUNNING`, complete and do nothing: its job will insert this one again.

**After a retry, assembly runs again on a run that already has candidates.** Never change or delete a
candidate with `"touchedAt"` set or one in any state other than `NEEDS_REVIEW` or `EXCLUDED`, and do not
make a second candidate from a region such a candidate already holds. Untouched ones may be replaced.

### Jobs that die

The worker leaves the run alone. The Node job runner marks a dead page job's page `FAILED`
(`error = 'PAGE_JOB_FAILED'`), inserting `import.assemble` if that was the last one, and moves a run
whose assemble job died to `FAILED`. Staff can retry both.

## Extraction tables

Every column not listed as required has a default.

| table | required on insert | other columns |
|---|---|---|
| `"ImportRun"` | `"editionFileId"` | `state` (`QUEUED|RUNNING|REVIEW_READY|COMPLETED|PARTIAL|CANCELLED|FAILED`), `"engineVersion"`, `"createdById"` |
| `"ImportPage"` | `"runId"`, `"pageNumber"` (unique pair) | `state` (`PENDING|RUNNING|DONE|FAILED`), `error`, `stats` jsonb |
| `"Candidate"` | `"runId"` | `state` (`NEEDS_REVIEW|VERIFIED|DRAFT_CREATED|LINKED|EXCLUDED|SPLIT|MERGED`), `kind` (`STORY|AD|NOTICE|UNCERTAIN`), `title`, `byline`, `confidence`, `flags` jsonb array, `"order"`, `"articleId"`, `"touchedAt"`, `version`, `"sourceIds"` (the last two belong to Node) |
| `"CandidateBlock"` | `"candidateId"`, `"pageNumber"`, `bbox` jsonb | `role` (`HEADLINE|DECK|BYLINE|BODY|CAPTION|IMAGE`), `text`, `source` (`TEXT|OCR|MANUAL`), `confidence`, `"order"` |

- `bbox` is `[x0, y0, x1, y1]`, fractions 0..1 of the page as shown, origin top left (the extractor's format).
- `flags` entries are `{"code": str, "message": str, "messageHi": str, "page": int (optional)}`.
- Excluded and unresolved regions are candidates too: state `EXCLUDED` with the reason in `flags`, kind
  `AD`, `NOTICE` or `UNCERTAIN`.
- A candidate's `title` and `byline` are what a draft gets; set them from the headline and byline text,
  and leave them NULL when unknown. `CAPTION` and `BODY` blocks become the body, `DECK` the summary.
- Body text: separate paragraphs with a blank line.
- `order` is a reserved word: always write `"order"`. Set `"updatedAt" = now()` on every update.

## Database login for the worker

Suggested grants. Migrations do not create this role; local development uses the owner login.

```sql
GRANT SELECT ON "Job", "Edition", "EditionFile", "EditionPage",
  "ImportRun", "ImportPage", "Candidate", "CandidateBlock" TO azt_worker;
GRANT INSERT, UPDATE ON "Job" TO azt_worker;
GRANT UPDATE (state, issues, validation, "scanStatus", evidence, "pdfSha256", "pdfSize",
  "publicPdf", "publicPdfSha256", "pageCount", "checkedAt", "updatedAt") ON "EditionFile" TO azt_worker;
GRANT INSERT, UPDATE ON "EditionPage", "ImportRun", "ImportPage", "Candidate", "CandidateBlock" TO azt_worker;
GRANT DELETE ON "Candidate", "CandidateBlock" TO azt_worker;
GRANT USAGE ON SEQUENCE "Job_id_seq", "EditionPage_id_seq", "ImportRun_id_seq", "ImportPage_id_seq",
  "Candidate_id_seq", "CandidateBlock_id_seq" TO azt_worker;
```

## Operations jobs

The API records its heartbeat and queues one `analytics.retention` job per Indian calendar day. It also records newly dead jobs for CMS notifications. The extraction worker reports its heartbeat during idle polling and active jobs, and samples cache bytes and file counts when it returns to polling.

`operations.cache.prune` is handled by the extraction worker. It removes up to the requested limit of old extraction cache files. `operations.media.purge` is handled by the API worker, which checks for references and recent writes before deleting. These jobs are created through the operations desk. The job payload and raw errors stay private.
