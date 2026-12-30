# API contract: issues, stories, search, extraction (M2-M4 first version)

Read `docs/architecture.md` first. All paths start with `/api`. Success is `{ data, ... }`; errors use the standard error shape.
Every write accepts `Idempotency-Key`. Writes to a versioned resource send `expectedVersion`; a mismatch is 409 CONFLICT with `details.currentVersion`.
Legacy fields and routes keep working for public readers. New columns are additive; backfill old rows, never drop.

## Browser access
The frontend proxies `/api/*` to the backend with a Next rewrite, so cookies are same-site and no token is kept in localStorage. Writes send `X-CSRF-Token` (from login or `GET /auth/me`).

## States
| Resource | States and edges |
|---|---|
| EditionFile | UPLOADING -> CHECKING -> READY or REJECTED; UPLOADING -> CANCELLED; REJECTED or CHECKING -> CHECKING (retry); READY -> REPLACED |
| Edition publication | UNRELEASED -> LIVE -> WITHDRAWN -> LIVE (a checked release again) |
| ArticleRevision | DRAFT -> IN_REVIEW -> CHANGES_REQUESTED -> DRAFT; IN_REVIEW -> APPROVED or REJECTED; APPROVED -> SCHEDULED -> APPROVED (cancel); APPROVED or SCHEDULED -> RELEASED; DRAFT, IN_REVIEW, CHANGES_REQUESTED, APPROVED, SCHEDULED or RELEASED -> SUPERSEDED |
| Article publication | UNRELEASED -> LIVE -> WITHDRAWN -> LIVE |
| ImportRun | QUEUED -> RUNNING -> REVIEW_READY -> COMPLETED; RUNNING -> PARTIAL -> RUNNING (retry failed pages) or REVIEW_READY; QUEUED, RUNNING or PARTIAL -> CANCELLED; RUNNING -> FAILED -> QUEUED |
| Candidate | NEEDS_REVIEW -> VERIFIED -> DRAFT_CREATED or LINKED; NEEDS_REVIEW or VERIFIED -> EXCLUDED, SPLIT or MERGED; EXCLUDED or VERIFIED -> NEEDS_REVIEW (reopen, reason) |

## Files and pages
Private bucket keys: `editions/{editionId}/files/{fileId}/source.pdf`, `.../pages/{n}/preview.jpg`, `.../pages/{n}/thumb.jpg`. Keys and signed URLs never appear in public responses. The API streams every asset after checking access on each request, so withdrawal is immediate. Range requests work for PDFs. Public assets: `Cache-Control: public, max-age=60, must-revalidate` with ETag. Staff-only assets: `private, no-store`.

| Method and path | Permission | Notes |
|---|---|---|
| POST /editions | edition.manage | `{title, startDate, endDate, year?, issueNo?, price?, description?}`; dates are required, `endDate` exclusive; overlap with another regular issue returns 409 unless `special: true` |
| PATCH /editions/:id | edition.manage | same fields plus `expectedVersion` |
| GET /admin/editions, GET /admin/editions/:id | revision.view | publication state, files, pages, blockers, allowedActions |
| POST /editions/:id/files | file.manage | `{name, size, sha256?}` -> `{fileId, partSize, uploadedParts}`; max 500 MB; PDF only; same sha256 on the same issue returns the existing file |
| PUT /edition-files/:id/parts/:n | file.manage | raw body, `partSize` is 5 MiB, streamed to storage multipart; resending a part is safe |
| GET /edition-files/:id | file.manage | state, uploadedParts, progress, issues (code, severity, message, messageHi, page) |
| POST /edition-files/:id/complete | file.manage | checks size and `%PDF-` signature, moves to CHECKING, enqueues `edition.prepare` |
| POST /edition-files/:id/cancel, /retry | file.manage | |
| POST /editions/:id/cover | file.manage | `{pageNumber}`; defaults to page 1 |
| POST /editions/:id/approve | approval.grant | `{fileId, sha256, clearedWholeFile: true, expectedVersion}`; the approval binds to file hash, dates and cover; changing any of them voids it |
| POST /editions/:id/release | publication.publish | needs a valid approval; sets LIVE and `releasedAt` |
| POST /editions/:id/withdraw | publication.withdraw | `{reason}`; PDF, pages, page text and search results stop at once |
| GET /editions, /editions/:slug, /editions/current | public | LIVE only; never file keys, notes or approval data |
| GET /editions/:slug/pages/:n/preview, /thumb, /editions/:slug/pdf, /editions/:slug/cover | public if LIVE, else revision.view | streamed |

`GET /editions/current` returns `{current, latest, isLate}` by issue dates in Asia/Kolkata. Legacy editions that already have `pdfUrl` are backfilled LIVE and keep using it.

## Stories
| Method and path | Permission | Notes |
|---|---|---|
| POST /articles | draft.create | creates Article plus revision 1 as DRAFT |
| PUT /articles/:id/draft | draft.edit | autosave; `{title, excerpt, content, author, featuredImage, imageAlt, imageCredit, regionIds, communityIds, categoryIds, expectedVersion}`; if the working revision is not DRAFT or CHANGES_REQUESTED, a new DRAFT is made from it |
| GET /admin/articles?state=&editionId=&q=&mine=&cursor= | revision.view | the queue, with counts per state |
| GET /admin/articles/:id | revision.view | working and live revision, pages, blockers, allowedActions |
| GET /admin/articles/:id/revisions | revision.view | history with actor and time |
| POST /articles/:id/restore-revision | draft.edit | `{revisionId}` copies into a new DRAFT |
| POST /articles/:id/submit, /request-changes, /reject, /approve | draft.submit or approval.request; approval.grant | reason required for the middle two; approve stores the content hash |
| POST /articles/:id/schedule, /unschedule | publication.schedule | `{publishAt}`; the job revalidates before release |
| POST /articles/:id/release | publication.publish; publication.correct if already live | `{revisionId, contentHash, correctionNote?}`; note required when correcting |
| POST /articles/:id/withdraw | publication.withdraw | `{reason}` |
| POST /articles/:id/publish-now | approval.grant and publication.publish | solo owner: submit, approve and release in one transaction, each step audited |
| PUT /articles/:id/pages | article.classify | `{links: [{editionFileId, pageNumber, regions?: [{x,y,w,h}]}]}`; 0..1 page fractions |
| POST /upload/image | media.upload | JPEG, PNG or WebP up to 15 MB; re-encoded to WebP, metadata stripped |

Public reads use only the live revision of a LIVE article. Withdrawn articles return 410 with no title or text. HTML is sanitised on write and again on render. A page link to an unreleased issue is omitted from public responses. Blockers (no title, no body, missing alt text, unverified page link) are returned as `[{code, message, messageHi}]` and stop approval.

## Search
`GET /search?q=&type=story|issue|page&from=&to=&category=&community=&region=&sort=relevance|latest&cursor=` returns `{data:[{type, title, snippet, url, date, editionLabel?, pageNumber?}], nextCursor}`.
Live articles and page text of LIVE editions only, checked at query time by join, not by a copied flag. NFC-normalised Hindi, `pg_trgm`, and a small alias table for name spellings (अग्रवाल, Agarwal, Aggarwal). Snippets are plain text with match ranges, not HTML.

## Jobs and the Python worker
Claim: `SELECT ... FOR UPDATE SKIP LOCKED` on QUEUED jobs whose `runAfter` has passed, or RUNNING ones whose lease expired. Lease 120 s, heartbeat every 30 s, backoff 30 s x 2^attempts, DEAD after `maxAttempts`. Every completion checks that `leasedBy` is still this worker. Node handles `article.release`; Python handles `edition.prepare` and `import.page`, `import.assemble`.
- `edition.prepare {fileId}`: download, preflight, render previews and thumbs, upload them, insert `EditionPage(fileId, pageNumber, widthPt, heightPt, rotation, textContent, textQuality, state)`, then set READY or REJECTED with `issues`. Pages are upserted, so a retry is safe. A failed page is marked FAILED and the file can still be READY with warnings.
- The worker DB login writes only to `Job`, `EditionFile` (state, checks), `EditionPage`, `ImportRun`, `ImportPage`, `Candidate`, `CandidateBlock`.

## Extraction and proof desk (M4)
`ImportRun(editionFileId, state, engineVersion)`, `ImportPage(runId, pageNumber, state, error, stats)`, `Candidate(runId, state, kind STORY|AD|NOTICE|UNCERTAIN, title, byline, confidence, flags, order, articleId?)`, `CandidateBlock(candidateId, pageNumber, bbox, role HEADLINE|DECK|BYLINE|BODY|CAPTION|IMAGE, text, source TEXT|OCR|MANUAL, confidence, order)`.
| Method and path | Permission |
|---|---|
| POST /edition-files/:id/imports; POST /imports/:id/cancel, /retry | extraction.run |
| GET /imports/:id, GET /imports/:id/pages/:n (page image, blocks, candidates) | proof.work |
| PATCH /candidates/:id (title, byline, kind, block text, order) | proof.work |
| POST /candidates/:id/split `{blockIds}`, /candidates/merge `{ids}`, /candidates/:id/exclude `{reason}`, /verify, /reopen | proof.work |
| POST /imports/:id/drafts `{candidateIds}` | draft.prepare; makes DRAFT articles with page links; ads and unverified candidates refused; never publishes |
Manual edits are kept: a new run never overwrites a candidate a person has touched.
