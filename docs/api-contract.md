# API contract: issues, stories, search, extraction (M2-M4 first version)

Read `docs/architecture.md` first. All paths start with `/api`. Success is `{ data, ... }`; errors use the standard error shape.
Every write accepts `Idempotency-Key`. Writes to a versioned resource send `expectedVersion`; a mismatch is 409 CONFLICT with `details.currentVersion`.
Legacy fields and routes keep working for public readers. New columns are additive; backfill old rows, never drop.

## Browser access
The frontend proxies `/api/*` to the backend with a Next rewrite. It forwards the `__Host-azt_session` cookie in production and `azt_session` elsewhere. Both cookies are HttpOnly, SameSite=Lax and use path `/`. The production cookie also has Secure. Cookie-authenticated writes send `X-CSRF-Token` from sign-in or `GET /auth/me`.

Each sign-in issues a fresh session. Sessions expire after seven days. Staff sessions also expire after twelve hours of inactivity. Activity is recorded at most once every five minutes. Private and authenticated responses use `Cache-Control: private, no-store` unless the route specifies a cache policy.

Production requires `MFA_REQUIRED` enabled, a valid `MFA_ENCRYPTION_KEY` and at least one `CORS_ORIGIN`. A Vercel preview can match the project pattern with `ALLOW_VERCEL_PREVIEWS=true`. An origin that fails CORS gets 403. Per IP and minute, search allows 600 requests, public reads 3000 (counted per API process) and writes 600. Login and reauthentication count failed attempts over 15 minutes, 50 per IP and 10 per account. MFA also counts failures per user, with a limit of 10 over 15 minutes. Other counters are shared across API processes. `TRUST_PROXY` must be set in production, or every visitor shares one address. Sign-in and MFA fail closed if their limits cannot be checked. Search stays available.

## Accounts

- `GET /auth/me` returns `{data: {id,email,name,role}, mfa: {required,enrolled,verified}, csrfToken, access: {staff,permissions}}`. Staff are ADMINs or users with a live ALLOW grant beyond reader rights. Permissions includes keys held in any scope, with global DENY grants applied. ADMINs receive all human permissions. The list is empty while MFA is owed. Resource permissions still depend on the scope and conditions of each grant.
- `POST /auth/reauth` takes `{password}` or `{code}` and returns `{ok: true}`. A confirmed authenticator code works here and is single-use across reauthentication and MFA verification. Reauthentication extends recent authentication for this session without changing its MFA verification status.
- User role, grant, invitation, status and MFA reset writes require authentication within the past 15 minutes. This also applies to revoking another user's sessions. A stale session gets 403 with `error.details: {requires: "reauth", methods: ["password", "code"]}`, listing only the methods the account can use.
- `PUT /users/role` refuses to promote an account with an unverified email to ADMIN unless the body has `overrideUnverifiedEmail: true` and a `reason`. The override is audited.
- Verified Google sign-in on an unverified password account removes the password and ends its sessions. An ADMIN or an account with a live ALLOW grant gets 409 instead of automatic linking.

### People and permissions

These routes require an active staff session with MFA satisfied. Permissions in the table for user management are global. Grant and invitation scope IDs are strings and required for EDITION, REGION, COMMUNITY, CATEGORY and CHANNEL, and omitted or null for GLOBAL.

| Method and path | Permission | Request and response |
|---|---|---|
| GET /users | user.manage | `{data: [{id,email,name,role,status,createdAt,emailVerified,mfaEnrolled,grants}]}`. The two verification fields are booleans. Each live grant is `{id,roleKey,permission,scopeType,scopeId,effect,reason,expiresAt}`. |
| GET /users/roles | role.manage | `{data: {roles,permissions}}`. Roles are `{key,label,labelHi,grants}` and permissions are `{key,label,labelHi}`. Assignable presets exclude public, viewer, admin and website_job. |
| PUT /users/role | role.manage | `{email,role,reason?,overrideUnverifiedEmail?}`. Role is ADMIN or VIEWER. |
| PUT /users/status | user.manage | `{email,status,reason?}`. A status change revokes all sessions for that account. |
| POST /users/:id/grants | role.manage | `{roleKey,scopeType,scopeId?,effect,expiresAt?,reason}`. Effect is ALLOW or DENY. Expiry is an ISO datetime or null. Returns 201 `{data: grant}`. |
| DELETE /users/grants/:grantId | role.manage | `{reason}`. Revokes the grant and returns `{ok: true}`. |
| GET /users/invitations | user.manage | `{data: [{id,email,roleKey,scopeType,scopeId,createdAt,expiresAt,status}]}`. Status is PENDING, ACCEPTED, EXPIRED or REVOKED. |
| POST /users/invitations | user.manage | `{email,roleKey,scopeType,scopeId?,reason}`. Returns 201 `{data: {id,token,expiresAt}}`. Expires after seven days and revokes earlier pending invitations to the same address. Copy the token from this response. Replaying the idempotency key returns 409. |
| DELETE /users/invitations/:id | user.manage | Revokes a pending invitation and returns `{ok: true}`. |
| POST /users/:id/reset-mfa | user.manage | `{reason}`. Removes TOTP and recovery codes and revokes all sessions. Returns `{ok: true}`. |
| POST /users/:id/revoke-sessions | user.manage | `{reason}`. Revokes all sessions. Returns `{ok: true}`. |
| GET /users/:id/access-history?cursor= | user.manage | `{data: [{id,occurredAt,action,actorEmail,reason,diff}], nextCursor}`. User audit events, newest first, 50 per page. The cursor is opaque and null after the last page. |

Delegated managers cannot modify ADMINs or their own grants. To delegate a preset, they need every permission in it in the same or a wider scope. Revoking a DENY also requires authority to delegate the rights it blocks. An ADMIN account cannot use the staff route to reset its own MFA. The last active ADMIN is protected.

### Redeeming an invitation

- `GET /auth/invitations/:token` returns `{data: {email,roleLabelHi,expiresAt,hasAccount}}`. The route allows 50 lookups per IP in 15 minutes. Unknown, used, revoked and expired invitations return 404.
- `POST /auth/invitations/accept` takes `{token,name?,password?}` and returns the login response and session cookie. New accounts need a password of at least 12 characters and at most 72 UTF-8 bytes. They start ACTIVE as VIEWER, receive the invitation's grant and retain an unverified email.
- Existing password accounts authenticate with their current password. Existing Google-only accounts accept using a signed-in session for the invited address. A suspended or deactivated account cannot accept. Each invitation can be used once and the inviter must still hold authority to delegate the role, including global user.manage and role.manage if the inviter is not an active ADMIN.

### Settings writes

`POST`, `PUT /:id` and `DELETE /:id` for `/regions`, `/communities`, `/categories` and `/directory` require `settings.manage` and MFA. Their public GET and write response shapes stay the same.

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
Private bucket keys: `editions/{editionId}/files/{fileId}/source.pdf`, `.../pages/{n}/preview.jpg`, `.../pages/{n}/thumb.jpg`. Keys and signed URLs never appear in public responses. The API streams every asset after checking access on each request, so withdrawal is immediate. Range requests work for PDFs. Public assets: `Cache-Control: public, max-age=60, must-revalidate` with ETag (a browser or proxy may keep a copy for up to 60 s after withdrawal). Staff-only assets: `private, no-store`.

| Method and path | Permission | Notes |
|---|---|---|
| POST /editions | edition.manage | `{title, startDate, endDate, year?, issueNo?, price?, description?}`; dates are required, `endDate` exclusive; overlap with another regular issue returns 409 unless `special: true` |
| PATCH /editions/:id | edition.manage | same fields plus `expectedVersion`; replaces the old PUT; dates of a LIVE issue cannot change (withdraw first) |
| GET /admin/editions, GET /admin/editions/:id | revision.view, or edition.manage / file.manage on your own issues | publication state, files, pages, blockers, allowedActions. `pages` and `blockers` describe `fileId`, the file awaiting approval (the newest usable one uploaded after the live file, else the live file); `liveFileId` is what readers get (null unless LIVE) |
| POST /editions/:id/files | file.manage | `{name, size, sha256?}` -> `{fileId, partSize, uploadedParts}`; max 500 MB; PDF only; same sha256 on the same issue returns the existing file, except a CANCELLED or REPLACED one, or one older than the live file (send the bytes again to roll back) |
| PUT /edition-files/:id/parts/:n | file.manage | raw body, `partSize` is 5 MiB, streamed to storage multipart; resending a part is safe |
| GET /edition-files/:id | file.manage | state, uploadedParts (part numbers), progress (0-100: share of pages whose text is read or that failed; at most 99 until READY), issues (code, severity, message, messageHi, page) |
| POST /edition-files/:id/complete | file.manage | checks size and `%PDF-` signature, moves to CHECKING, enqueues `edition.prepare` |
| POST /edition-files/:id/cancel, /retry | file.manage | |
| GET /edition-files/:id/pdf, /pages/:n/preview, /pages/:n/thumb | revision.view, or edition.manage / file.manage on your own issues | staff preview of any uploaded file, including a replacement for a LIVE issue; `private, no-store`; Range for the PDF |
| POST /editions/:id/cover | file.manage | `{pageNumber, expectedVersion}`; defaults to page 1; the page must exist in the file awaiting approval (`fileId` above), and that file must be READY |
| POST /editions/:id/approve | approval.grant | `{fileId, sha256, clearedWholeFile: true, expectedVersion}`; the approval binds to file hash, dates and cover; changing any of them voids it |
| POST /editions/:id/release | publication.publish | needs a valid approval; sets LIVE and `releasedAt`. On a LIVE issue it releases a newly approved file or cover as a correction (also needs publication.correct) |
| POST /editions/:id/withdraw | publication.withdraw | `{reason}`; PDF, pages, page text and search results stop at once |
| GET /editions, /editions/:slug, /editions/current | public | LIVE only; never file keys, notes or approval data |
| GET /editions/:slug/pages/:n/preview, /thumb, /editions/:slug/pdf, /editions/:slug/cover | public if LIVE, else revision.view | streamed |

An `edition.prepare` job that dies leaves its file REJECTED with issue `PREPARE_FAILED`. A legacy edition with no `pdfUrl` and no released file is hidden from readers.

`GET /editions/current` returns `{current, latest, isLate}` by issue dates in Asia/Kolkata. Legacy editions that already have `pdfUrl` are backfilled LIVE and keep using it.

## Directory uploads
`POST /upload/pdf?folder=directory` (settings.manage, multipart field `file`) returns `{url}`. Only `folder=directory`; the bytes must start with `%PDF-`; anything else is 400 VALIDATION. These PDFs are still public objects, unlike issue files. Issue PDFs go through `POST /editions/:id/files`.

## Stories
| Method and path | Permission | Notes |
|---|---|---|
| GET /articles?page=&limit=&skip=&take= | public | `{data, total, page, limit}`; `limit` and `take` are capped at 100 (use `total` to page); negative or non-numeric values are 400 |
| POST /articles | draft.create | creates Article plus revision 1 as DRAFT; returns `{id, version, slug, revisionId, state, contentHash, publication}`; every story command returns the same shape. The slug never changes afterwards |
| PUT /articles/:id | draft.edit; publication.publish for `isHighlighted`, `score` | placement only: `{editionId?, pdfPageNumber?, standalone?, isHighlighted?, score?, expectedVersion?}`; also needs publication.correct to move a live story. Title, text, tags and `isPublished` are refused |
| DELETE /articles/:id | draft.edit | only a story never published |
| PUT /articles/:id/draft | draft.edit | autosave; `{title, excerpt, content, author, featuredImage, imageAlt, imageCredit, regionIds, communityIds, categoryIds, expectedVersion}`; if the working revision is not DRAFT or CHANGES_REQUESTED, a new DRAFT is made from it |
| GET /admin/articles?state=&editionId=&q=&mine=&cursor= | revision.view; other staff see their own | the queue, with counts per state |
| GET /admin/articles/:id | revision.view, or the creator | working and live revision, pages, blockers, allowedActions (permission names) |
| GET /admin/articles/:id/revisions | revision.view | history with actor and time |
| POST /articles/:id/restore-revision | draft.edit | `{revisionId}` copies into a new DRAFT |
| POST /articles/:id/submit, /request-changes, /reject, /approve | draft.submit or approval.request; approval.grant | reason required for the middle two; approve stores the content hash |
| POST /articles/:id/schedule, /unschedule | publication.schedule | `{publishAt, correctionNote?}`; note required if the story is live. The job re-checks permission, text and blockers; on failure the revision returns to APPROVED with `reason` |
| POST /articles/:id/release | publication.publish; publication.correct if already live | `{revisionId, contentHash, correctionNote?}`; note required when correcting |
| POST /articles/:id/withdraw | publication.withdraw | `{reason}` |
| POST /articles/:id/publish-now | approval.grant and publication.publish | solo owner: submit, approve and release in one transaction, each step audited |
| PUT /articles/:id/pages | article.classify | `{links: [{editionFileId, pageNumber, regions?: [{x,y,w,h}]}]}`; 0..1 page fractions; needs publication.correct if live. Releasing a replacement file marks old links unverified |
| GET /media/:name | public while a live story shows it; else media.upload, revision.view, or signed in (second factor done) and able to open a story with a revision that uses it (its creator, or revision.view on it, as GET /admin/articles/:id) | uploaded story pictures; 404 otherwise; `private, no-store` unless live |
| POST /upload/image | media.upload | JPEG, PNG or WebP up to 15 MB; re-encoded to WebP, metadata stripped; returns `{url: "/api/media/{uuid}.webp"}` |

`expectedVersion` is required on draft save and optional on other story commands. There is no assignment model yet: a story's creator is its assignee. Public reads use only the live revision of a LIVE article. Withdrawn articles return 410 with no title or text. HTML is sanitised on write and again on render. A page link to an unreleased issue is omitted from public responses. Blockers (no title, no body, missing alt text, unverified page link) are returned as `[{code, message, messageHi}]` and stop approval.

## Search
`GET /search?q=&type=story|issue|page&from=&to=&category=&community=&region=&sort=relevance|latest&cursor=` returns `{data:[{type, title, snippet, matches, url, date, editionLabel?, pageNumber?}], nextCursor}`. `matches` is `[[start, end]]` into `snippet`. `category`, `community` and `region` are slugs and limit results to stories.
Live articles and page text of LIVE editions only, checked at query time by join, not by a copied flag. NFC-normalised Hindi, `pg_trgm`, every word must match, and a small alias table (`SearchAlias`) for name spellings (अग्रवाल, Agarwal, Aggarwal). Snippets are plain text with match ranges, not HTML.

## Jobs and the Python worker
Claim: `SELECT ... FOR UPDATE SKIP LOCKED` on QUEUED jobs whose `runAfter` has passed, or RUNNING ones whose lease expired. Lease 120 s, heartbeat every 30 s, backoff 30 s x 2^attempts, DEAD after `maxAttempts`. Every completion checks that `leasedBy` is still this worker. Node handles `article.release`; Python handles `edition.prepare` and `import.page`, `import.assemble`.
- `edition.prepare {fileId}`: download, preflight, render previews and thumbs, upload them, insert `EditionPage(fileId, pageNumber, widthPt, heightPt, rotation, textContent, textQuality, state)`, then set READY or REJECTED with `issues`. Pages are upserted, so a retry is safe. A failed page is marked FAILED and the file can still be READY with warnings.
- The worker DB login writes only to `Job`, `EditionFile` (state, checks), `EditionPage`, `ImportRun`, `ImportPage`, `Candidate`, `CandidateBlock`.

## Extraction and proof desk (M4)
All routes need a signed-in staff session (MFA done), answer `{data}` with `Cache-Control: private, no-store`, and are scoped to the issue: a production operator only on issues they created. All writes accept `Idempotency-Key`.

| Method and path | Permission | Body |
|---|---|---|
| POST /edition-files/:id/imports | extraction.run | none; 201 `{id, state: "QUEUED"}` |
| GET /edition-files/:id/imports | proof.work or extraction.run | list of runs, newest first |
| POST /imports/:id/cancel | extraction.run | none; `{id, state: "CANCELLED"}` |
| POST /imports/:id/retry | extraction.run | none; failed pages only; `{id, state, pages: [n]}` |
| GET /imports/:id | proof.work | run |
| GET /imports/:id/pages/:n | proof.work | page |
| PATCH /candidates/:id | proof.work | `{expectedVersion, title?, byline?, kind?, order?, blocks?: [{id, text?, role?, order?}]}`; returns the candidate |
| POST /candidates/:id/verify | proof.work | `{expectedVersion}`; returns the candidate |
| POST /candidates/:id/exclude, /reopen | proof.work | `{expectedVersion, reason}`; returns the candidate |
| POST /candidates/:id/split | proof.work | `{expectedVersion, blockIds}`; returns `[rest, chosen]` |
| POST /candidates/merge | proof.work | `{candidates: [{id, expectedVersion}]}` (2 to 50); returns the new candidate |
| POST /imports/:id/drafts | draft.prepare | `{candidateIds}` (1 to 100) |

### Shapes
```
RunListItem  {id, editionFileId, state, engineVersion, createdAt, updatedAt,
              pageCount, pagesDone, failedPages: [n], counts}
Run          {id, editionFileId, editionId, state, engineVersion, createdAt, updatedAt, counts,
              pages: [{pageNumber, state, error, counts}],
              candidates: [Candidate without blocks]}
Page         {runId, runState, editionFileId, pageNumber, pageCount, state, error, stats,
              widthPt, heightPt, image: {preview, thumb},   // paths under the API base, need the session
              counts, candidates: [Candidate]}              // every one with a block on this page
Candidate    {id, runId, state, kind, title, byline, confidence, flags, order, articleId,
              version, touchedAt, sourceIds, pages: [n], blocks: [Block]}
Block        {id, pageNumber, bbox: [x0, y0, x1, y1], role, text, source, confidence, order}
counts       {total, needsReview, unresolved, ads, verified, excluded, drafted}
flag         {code, message, messageHi, page?}
Drafts       {runId, state, drafts: [{candidateId, articleId, slug, created, missingImages}]}
```
`bbox` is in fractions of the page, origin top left. `counts` leave out SPLIT and MERGED rows; `unresolved` is kind UNCERTAIN still NEEDS_REVIEW; `ads` is kind AD in any other state. A run's `candidates` include SPLIT and MERGED rows (history, hide them in the list); a page's do not. A candidate's `blocks` include those on other pages.

### Rules
- Start: the file must be READY (409 BLOCKED); one QUEUED, RUNNING or PARTIAL run per file (409 CONFLICT, `details.runId`).
- `expectedVersion` is required on every candidate write; a mismatch is 409 CONFLICT with `details.currentVersion`. A move the state table does not allow is 409 ILLEGAL_TRANSITION. Nothing on a CANCELLED run can change (409 BLOCKED).
- PATCH only while NEEDS_REVIEW: reopen a VERIFIED or EXCLUDED item first. Changed block text gets `source: MANUAL`. A blank `title` or `byline` clears it. Changing a block's text does not change `title`.
- Exclude stores the reason as a flag `EXCLUDED_BY_STAFF`; reopen removes that flag.
- Split: `blockIds` is some, not all, of the item's blocks. Each part takes its title and byline from its own headline and byline blocks. Merge: blocks follow the order listed; kinds that differ become UNCERTAIN. Split and merge results are NEEDS_REVIEW, and `sourceIds` names the originals.
- Drafts: each id must be a VERIFIED STORY, or nothing is made: 409 BLOCKED with `details: [{candidateId, code: NOT_VERIFIED|NOT_A_STORY, message, messageHi}]`. An id already drafted returns its article with `created: false`. Makes a DRAFT article (body from BODY and CAPTION blocks, summary from DECK, headline and byline from the candidate, nothing else filled in) with page links and regions. Never submits or publishes. The run must be REVIEW_READY, PARTIAL or COMPLETED; it becomes COMPLETED when a REVIEW_READY run has nothing left to review and no verified story undrafted.
- A new run is separate: it never changes another run's candidates.
- Drafts take the story's `IMAGE` blocks' crops in block order: the first becomes `featuredImage`, the rest are `<img>` after the body text, each followed by the `CAPTION` block printed after it (the main picture's caption stays in the text: there is no caption field). Alt text is left empty, so `MISSING_ALT` blocks release until staff write it. `missingImages` counts pictures that could not be brought (0 when `created` is false).

### Known gaps
- A second run on the same file can draft a story that an earlier run already drafted.
- LINKED (attach a candidate to an existing article) has no route yet.

## Reader submissions

Public routes require no sign-in and use `Cache-Control: private, no-store`.

| Method and path | Body and result |
|---|---|
| POST /submissions | Multipart with `kind, name, phone?, email?, title, body, locality?, eventDate?, articleSlug?, page?, listingReference?, contactPermission?, whatsappOk?, consent, photoPermission?, startedAt?, website?`. Supply phone or email, `consent=true` and a millisecond form start time. Returns 201 `{data:{reference, followUpCode}}`. The code is shown only in this response. Reusing an intake idempotency key returns 409 without the code. |
| POST /submissions/lookup | `{reference, code}` returns `{data:{state, messages:[{direction, text, createdAt}]}}`. State is a Hindi label. A wrong reference or code returns the same 404. |
| POST /submissions/reply, /submissions/withdraw | Same credentials, plus `text` for reply. Returns the updated follow-up view. |

Files use multipart fields `photos` (6 JPEG/PNG/WebP, 10 MiB each, re-encoded, photo permission required), `voice` (1 WebM/Ogg/M4A/MP3/WAV, 25 MiB) and `clip` (1 MP4, 60 MiB). Intake allows 6 attempts per IP per hour. Lookup, reply and withdrawal share a separate limit of 10 attempts per IP per 15 minutes. Both counters are stored in Postgres and shared across API processes. Deployments behind proxies need the correct `TRUST_PROXY` hop count and a trusted forwarding chain for Express client IP resolution. The honeypot and a fill time under two seconds mark an item SPAM. Matching normalized text of the same kind within a day is linked as DUPLICATE.

Staff routes require an active staff session with MFA satisfied. NEWS, EVENT, CORRECTION, LISTING and CONTACT use `submission.manage`. ADVERTISING uses `lead.manage`. ADMIN can see both. Unavailable or out-of-scope items return 404. Writes recheck the session and the caller's permission on the item inside the transaction, including when replaying an idempotency key.

| Method and path | Notes |
|---|---|
| GET /admin/submissions | `q, kind, state, assignee, page, limit`. Assignee accepts an ID, `mine` or `unassigned`. Returns `{data,total,page,limit,assignees}` within the caller's scope. |
| GET /admin/submissions/:id | Detail, private contacts, thread, attachment metadata, available actions, transitions and draft blockers. |
| GET /admin/submissions/:id/attachments/:attachmentId | Authorized stream with private no-store and nosniff. Audio and video are attachments. |
| POST /admin/submissions/:id/{assign,transition,request-details,note,duplicate,convert,reopen,redact} | All take `expectedVersion`. Assign takes `assignedToId`. Transition takes `state` and requires `reason` to resolve, reject or mark spam. Request-details and note take `text`. Duplicate takes the original `reference` and `reason`. Reopen and redact require `reason`. Request-details writes to the thread only. Convert makes one unpublished draft and requires `draft.create`, plus `media.upload` when copying photos. Redact requires `submission.manage`, revokes attachment access immediately and queues permanent object removal. |

Main path is RECEIVED → SCREENING → ASSIGNED → VERIFYING → CONVERTED or RESOLVED. NEEDS_DETAILS accepts reader replies. The DUPLICATE, SPAM, REJECTED and WITHDRAWN branches can reopen to SCREENING. Internal notes, contact details, storage keys and code hashes are absent from public responses.

## Events, competitions and registrations

Staff routes require an active staff session with MFA satisfied. `event.manage` applies globally or to the event's region or community. An out-of-scope or missing event returns 404 to staff. Commands recheck the live session and the event's scope inside the transaction, including idempotent replays and attendance exports. Uploads also recheck `media.upload` on the event. The assignable `events_editor` preset includes both permissions and can be used in invitations.

Registration counts all attempts and allows 30 per IP per 15-minute window. Lookup, withdrawal and consent share limits of 50 failed attempts per IP and 10 failed attempts per reference across all IPs in the same window. References are trimmed and uppercased for counting. These counters are stored in Postgres and shared across API processes.

| Method and path | Access | Contract |
|---|---|---|
| GET /events | public | `time=upcoming\|past`, `kind=EVENT\|COMPETITION`, `community` and `region` slugs, `page`, `limit`. Returns `{data,total,page,limit}`. |
| GET /events/:slug, /events/:slug/calendar.ics | public | Published, postponed, cancelled and completed events. Calendar dates are in Asia/Kolkata for all-day events. The calendar end is exclusive. |
| GET /events/:slug/media/:assetId | public | The event's cover or a cleared gallery photo with current consent. |
| POST /events/:slug/entries | public | Name, locality, phone and/or email. Banded competitions take `dateOfBirth`; other events take `isMinor`. Minors need guardian name, phone, `guardianConsent: true` and `guardianConsentVersion: "1"`. Publication consents are optional booleans. The response contains `{reference,code,state}`. The code is shown on the first successful response only. A replay with the same idempotency key returns 409. |
| POST /entries/lookup, /entries/withdraw, /entries/consent | reference and code | Each takes `{reference,code}`; consent also takes `publishResultConsent` and `publishPhotoConsent`. Invalid references and codes have the same 404 response. Valid withdrawal and consent replays return 409. Public forms accept a honeypot field named `website`. |
| GET /admin/events, /admin/events/:id | event.manage | List accepts `q,state,kind,time,deleted,page,limit`. Detail includes entries, photos and the next eligible waitlisted entry when a seat is free. |
| POST /admin/events, PATCH /admin/events/:id | event.manage | Create a draft or edit details and age bands. PATCH takes `expectedVersion`. Published slugs are stable. |
| POST /admin/events/:id/actions/:action | event.manage | `publish`, `open`, `close`, `reschedule`, `postpone`, `cancel`, `complete`, `delete`, `restore`, `approve-results`, `approve-gallery`. Pass `expectedVersion`. Reschedule takes `startsAt, endsAt, allDay, reason`; postponement and cancellation take `reason` for the public notice. Approval returns `heldBack` with entry IDs, or photo IDs and the relevant entry IDs. |
| POST /admin/events/:id/entries/:entryId/:action | event.manage | `accept`, `waitlist`, `decline`, `attend`, `withdraw`, `duplicate`, `result`, `redact`. Pass the entry's `expectedVersion`; optionally pass `note`. Duplication takes `duplicateOfId`; result takes nullable `resultRank` and `resultText`. |
| POST /admin/events/:id/entries/bulk | event.manage | `{action: "accept" or "decline", items: [{id,expectedVersion}]}`, up to 50. Returns success or an error per item. |
| GET /admin/events/:id/attendance.csv | event.manage | Accepted and attended entries only. UTF-8 BOM, formula-safe fields, audited, private and no-store. A replay with the same idempotency key returns 409. |
| POST /admin/events/:id/media/:kind | event.manage + media.upload | Multipart `file`, kind `COVER` or `GALLERY`. Attach the returned ID in `coverAssetId` or to a photo. |
| GET /admin/events/:id/media/:assetId | event.manage | Staff preview of an uploaded photo. |
| POST /admin/events/:id/photos, PATCH or DELETE /admin/events/:id/photos/:photoId | event.manage | Writes take event `expectedVersion`. Create and edit also take `assetId,caption,credit,altText,order,entryIds`. |

Capacity counts accepted and attended entries, including per-band limits. Registration starts in pending review or, when the relevant capacity is full and enabled, on the waitlist. Seats are never assigned automatically. Date changes on a published event use reschedule, and cannot move an active registrant into a different age band. Results and photos are cleared independently. Public details and media are read with no-store and recheck each participant's consent, including guardian consent where needed. Public photo URLs use `GET /events/:slug/media/:assetId`.
