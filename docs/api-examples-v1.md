# Interface examples v1

Examples use invented records. The CMS uses its existing `/api` paths. The distribution API uses `/api/v1`. The [API contract](api-contract.md) defines complete responses and action-specific permissions. The [OpenAPI file](generated/openapi.json) lists routes and available schemas. Some responses below are abbreviated to the fields relevant to the operation.

Send the session cookie and `X-CSRF-Token` on browser writes. A programmatic CMS caller can send its own staff session as `Authorization: Bearer <staff-session>`. Every operation still checks the current account, MFA, permission and resource scope. An unavailable private object gives 404. A story ID stays fixed across revisions, and an issue ID stays fixed across replacement files. Use the exact `revisionId` or `editionFileId` when referring to a copy.

## Authenticated commands and retries

```http
POST /api/articles/42/submit
Cookie: __Host-azt_session=<staff-session>
X-CSRF-Token: <csrf-token>
Idempotency-Key: submit-story-42-v2
Content-Type: application/json

{"expectedVersion":2}
```

With `draft.submit` or `approval.request` as applicable, a successful response contains:

```json
{"data":{"id":42,"slug":"library","version":3,"publication":"UNRELEASED","revisionId":71,"state":"IN_REVIEW","contentHash":"<revision-hash>"}}
```

After a connection failure, retry the same body and key for the same operation. A modified request uses a new key. Where a resource has a version, send the version last read. On 409 `CONFLICT` with `details.currentVersion`, load the current copy and reconcile edits before sending a new command and key. For `BLOCKED`, resolve the reported blockers. A 429 supplies rate-limit information for retry. Secret-creating commands return 409 on an idempotent replay after success.

## Private assets

With scoped `file.manage`, reserve a file with `POST /api/editions/18/files`, key `issue-18-pdf-a` and JSON `{"name":"jan-issue.pdf","size":6500}`. Response 201:

```json
{"data":{"fileId":31,"partSize":5242880,"uploadedParts":[],"state":"UPLOADING"}}
```

Send `PUT /api/edition-files/31/parts/1` with `Content-Type: application/octet-stream` and the 6,500 bytes. Poll `GET /api/edition-files/31` for `uploadedParts` and post to `/api/edition-files/31/complete` to begin checks. An authorized preview request and response:

```http
GET /api/edition-files/31/pdf
Authorization: Bearer <staff-session>
Range: bytes=0-1023
```

```http
HTTP/1.1 206 Partial Content
Content-Type: application/pdf
Content-Range: bytes 0-1023/6500
Cache-Control: private, no-store
X-Robots-Tag: noindex

<first 1024 PDF bytes>
```

The preview needs issue access. The image preview is `GET /api/edition-files/31/pages/2/preview`, which returns JPEG bytes when the page is ready.

## Import status

Permission `proof.work` on the issue. `GET /api/imports/58`:

```json
{"data":{"id":58,"editionId":18,"editionFileId":31,"state":"PARTIAL","engineVersion":null,"allowedActions":["proof.work","extraction.run"],"pages":[{"pageNumber":1,"state":"DONE","error":null},{"pageNumber":2,"state":"FAILED","error":"OCR_TIMEOUT"}]}}
```

With scoped `extraction.run`, `POST /api/imports/58/retry` with key `retry-import-58-1` queues failed work on the same run. `GET /api/imports/58/pages/2` returns the page state, results, and staff image paths.

```json
{"data":{"id":58,"state":"RUNNING","pages":[2]}}
```

## Issue metadata

With scoped `edition.manage`, send `PATCH /api/editions/18`, key `issue-18-v4` and JSON:

```json
{"expectedVersion":4,"title":"जनवरी अंक","startDate":"2026-12-13","endDate":"2027-01-13"}
```

Response excerpt:

```json
{"data":{"id":18,"slug":"jan-issue","title":"जनवरी अंक","version":5,"publication":"UNRELEASED","startDate":"2026-12-12T18:30:00.000Z","endDate":"2027-01-12T18:30:00.000Z"}}
```

Dates cover the start day through the day before the end date in India. Live issue changes also require `publication.correct`. Live dates require withdrawal and a new approval before release.

## Article revisions

With scoped `draft.edit`, send `PUT /api/articles/42/draft`, key `draft-42-v3` and:

```json
{"expectedVersion":3,"title":"मोहल्ले में नया पुस्तकालय","excerpt":"सोमवार से खुलेगा।","content":"<p>पुस्तकालय सोमवार से खुलेगा।</p>"}
```

Response:

```json
{"data":{"id":42,"slug":"library","version":4,"publication":"UNRELEASED","revisionId":72,"state":"DRAFT","contentHash":"<revision-hash>"}}
```

With `revision.view`, `GET /api/admin/articles/42/revisions` returns `{"data":[{"id":72,"articleId":42,"number":2,"state":"DRAFT","title":"मोहल्ले में नया पुस्तकालय","contentHash":"<revision-hash>"}]}` among the stored revisions.

## Page references

With scoped `article.classify`, plus `publication.correct` if live, send `PUT /api/articles/42/pages` with key `pages-story-42-v4`:

```json
{"expectedVersion":4,"links":[{"editionFileId":31,"pageNumber":2,"regions":[{"x":0.1,"y":0.2,"w":0.4,"h":0.25}]}]}
```

Response excerpt `{"data":{"id":42,"revisionId":72,"version":5,"state":"DRAFT"}}`. Read the links in `GET /api/admin/articles/42`. Readers get the issue slug and printed page link only if the exact issue file is live and the reference is verified.

## Suggestions

With scoped `revision.annotate`, send `POST /api/articles/42/annotations`, key `suggest-42-v5`:

```json
{"expectedVersion":5,"revisionId":72,"kind":"SUGGESTION","field":"title","replacement":"जनकपुरी में नया पुस्तकालय","text":"इलाके का नाम जोड़ें।"}
```

Response excerpt: `{"data":{"id":42,"version":6,"revisionId":72,"state":"DRAFT"}}`. Read annotation IDs on the staff story view. With `suggestion.resolve` and `draft.edit`, `POST /api/articles/42/annotations/17/decision` with key `accept-17-v6` and `{"expectedVersion":6,"state":"ACCEPTED"}` returns the updated story command result at version 7.

## Publication status

After review, `approval.grant` approves the active revision. To release it, use `publication.publish` with `POST /api/articles/42/release`, key `release-42-v9` and:

```json
{"expectedVersion":9,"revisionId":72,"contentHash":"<approved-revision-hash>"}
```

Response:

```json
{"data":{"id":42,"slug":"library","version":10,"revisionId":72,"state":"RELEASED","publication":"LIVE","contentHash":"<approved-revision-hash>"}}
```

Use `publication.correct` as well when replacing a live story, and provide `correctionNote`. For an issue, `POST /api/editions/18/approve` needs `approval.grant`, the exact file ID and SHA-256, `clearedWholeFile:true` and its current version. `POST /api/editions/18/release` needs `publication.publish` (and `publication.correct` for a replacement). Send the new version and a new idempotency key. A successful issue response includes `{"data":{"id":18,"slug":"jan-issue","publication":"LIVE","version":7,"releasedAt":"2026-12-31T09:30:00.000Z"}}`. Withdrawal uses `publication.withdraw` and a reason.

## Feed and changes

An admin with recent sign-in can send `POST /api/admin/feed-tokens`, key `reader-feed-1`, and `{"label":"खबरों की फ़ीड","scope":"STORIES"}`. Keep the one-time token from the 201 response in the consumer's secret store. `GET /api/admin/feed-tokens` lists metadata. `DELETE /api/admin/feed-tokens/4` marks ID 4 revoked.

```json
{"data":{"id":4,"label":"खबरों की फ़ीड","scope":"STORIES","createdAt":"2026-12-31T08:00:00.000Z","revokedAt":null,"token":"<one-time-feed-token>"}}
```

```http
GET /api/v1/feed?limit=50
Authorization: Bearer <feed-token>
```

```json
{"data":[{"id":42,"kind":"STORY","status":"LIVE","title":"मोहल्ले में नया पुस्तकालय","summary":"सोमवार से खुलेगा।","revision":72,"canonicalUrl":"https://allzonetimes.com/articles/library","publishedAt":"2026-12-31T09:30:00.000Z","classification":{"regions":[3],"communities":[],"categories":[2],"tags":[]},"corrected":false,"media":[{"url":"https://allzonetimes.com/api/media/00000000-0000-4000-8000-000000000005.webp","rights":"CLEARED","expiresAt":null}]}],"nextCursor":null,"changeCursor":"30"}
```

```http
GET /api/v1/changes?cursor=30
Authorization: Bearer <feed-token>
```

```json
{"data":[{"cursor":"33","kind":"STORY","action":"WITHDRAW","occurredAt":"2026-12-31T11:30:00.000Z","item":{"id":42,"status":"WITHDRAWN"}}],"nextCursor":"33","hasMore":false}
```

With a revoked token, both reads return 401 with the standard error shape. See the [distribution contract](api-contract.md#distribution-api-v1) for initial sync, polling and replay.
