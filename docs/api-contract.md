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
| POST /users/:id/recovery | ADMIN with recent authentication | `{reason}` → 201 `{data:{token,expiresAt}}`. The new 30-minute link replaces the previous link for an active password account. Copy it when issued. An idempotency replay returns 409. |
| POST /users/:id/revoke-sessions | user.manage | `{reason}`. Revokes all sessions. Returns `{ok: true}`. |
| GET /users/:id/access-history?cursor= | user.manage | `{data: [{id,occurredAt,action,actorEmail,reason,diff}], nextCursor}`. User audit events, newest first, 50 per page. The cursor is opaque and null after the last page. |
| GET /users/:id/work-transfer | user.manage and assignment rights on all affected work | `{data:{stories,editions,people:[{id,name}]}}`. Counts open work and lists active replacements eligible for every assignment. |
| POST /users/:id/work-transfer | same | `{toUserId}` → `{data:{stories,editions}}`. Moves the assignments together, retaining roles, due dates and notes. If the replacement already has the same work, their assignment is kept. |

Delegated managers cannot modify ADMINs or their own grants. To delegate a preset, they need every permission in it in the same or a wider scope. Revoking a DENY also requires authority to delegate the rights it blocks. An ADMIN account cannot use the staff route to reset its own MFA. The last active ADMIN is protected.

### Redeeming an invitation

- `GET /auth/invitations/:token` returns `{data: {email,roleLabelHi,expiresAt,hasAccount}}`. The route allows 50 lookups per IP in 15 minutes. Unknown, used, revoked and expired invitations return 404.
- `POST /auth/invitations/accept` takes `{token,name?,password?}` and returns the login response and session cookie. New accounts need a password of at least 12 characters and at most 72 UTF-8 bytes. They start ACTIVE as VIEWER, receive the invitation's grant and retain an unverified email.
- Existing password accounts authenticate with their current password. Existing Google-only accounts accept using a signed-in session for the invited address. A suspended or deactivated account cannot accept. Each invitation can be used once and the inviter must still hold authority to delegate the role, including global user.manage and role.manage if the inviter is not an active ADMIN.

`POST /auth/recovery` accepts `{token,password}` from the password recovery page. The page reads the token from the URL fragment. An expired, consumed or superseded link returns 404. A successful replacement revokes the account's sessions and preserves its MFA enrollment.

### Settings writes

`POST`, `PUT /:id` and `DELETE /:id` for `/regions`, `/communities`, `/categories` and `/directory` require `settings.manage` and MFA. Their public GET and write response shapes stay the same.

## States
| Resource | States and edges |
|---|---|
| EditionFile | UPLOADING -> CHECKING -> READY, REJECTED, NEEDS_EXPORT or ARCHIVED; UPLOADING -> INTERRUPTED -> UPLOADING (resume); an open upload can be CANCELLED; REJECTED or CHECKING -> CHECKING (retry); READY -> REPLACED; NEEDS_EXPORT -> ARCHIVED when the PDF is accepted |
| Edition publication | UNRELEASED -> LIVE -> WITHDRAWN -> LIVE (a checked release again) |
| ArticleRevision | DRAFT -> IN_REVIEW -> CHANGES_REQUESTED -> DRAFT; IN_REVIEW -> APPROVED or REJECTED; APPROVED -> SCHEDULED -> APPROVED (cancel); APPROVED or SCHEDULED -> RELEASED; DRAFT, IN_REVIEW, CHANGES_REQUESTED, APPROVED, SCHEDULED or RELEASED -> SUPERSEDED |
| Article publication | UNRELEASED -> LIVE -> WITHDRAWN -> LIVE |
| ImportRun | NEEDS_EXPORT -> PREFLIGHT -> QUEUED on acceptance or NEEDS_EXPORT on rejection; QUEUED -> RUNNING -> REVIEW_READY -> COMPLETED; RUNNING -> PARTIAL -> RUNNING (retry failed pages) or REVIEW_READY (manual review); QUEUED or RUNNING -> PAUSED -> QUEUED; RUNNING -> BLOCKED -> QUEUED (manual assembly); RUNNING -> FAILED -> QUEUED; open runs can be cancelled where allowed |
| Candidate | NEEDS_REVIEW -> VERIFIED -> DRAFT_CREATED or LINKED; NEEDS_REVIEW or VERIFIED -> EXCLUDED, SPLIT or MERGED; EXCLUDED or VERIFIED -> NEEDS_REVIEW (reopen, reason) |

## Files and pages
Private bucket keys include `editions/{editionId}/files/{fileId}/source.pdf`, `.../pages/{n}/preview.jpg` and `.../pages/{n}/thumb.jpg`. Keys and signed URLs stay private. The API checks access on every asset request, including conditional and range requests. Public assets use `Cache-Control: no-store` with an ETag. Staff assets use `private, no-store`.

| Method and path | Permission | Notes |
|---|---|---|
| POST /editions | edition.manage | `{title, startDate, endDate, year?, issueNo?, price?, description?}`; dates are required, `endDate` exclusive; overlap with another regular issue returns 409 unless `special: true` |
| PATCH /editions/:id | edition.manage | same fields plus `expectedVersion`; replaces the old PUT; dates of a LIVE issue cannot change (withdraw first) |
| GET /admin/editions, GET /admin/editions/:id | scoped edition access | Publication state, assignments, `needsOwner`, files, pages, blockers, `allowedActions` and Hindi `deniedActions`. Actions include `extraction.run`, `proof.work` and `draft.prepare`. `pages` and `blockers` describe `fileId`, the file awaiting approval (the newest usable one uploaded after the live file, else the live file); `liveFileId` is what readers get (null unless LIVE). The list includes the latest READY `fileId` (or null), `pageCount`, `drafted` and `needsReview`. |
| GET /admin/editions/:id/assignment-options | edition.assign | `{data:[{id,name}]}` for active staff with the production rights on this issue. |
| POST /editions/:id/assignments | edition.assign | `{userId,dueAt?,note?,expectedVersion}` → `{data:{id,version}}`. |
| DELETE /editions/:id/assignments/:assignmentId | edition.assign | `{expectedVersion}`; ends the assignment and returns the issue ID and version. |
| POST /editions/:id/files | file.manage | `{name, size, sha256?, exportForId?, intakeMetadata?}` -> `{fileId, partSize, uploadedParts, state}`; see print intake for formats and limits; the same checksum can resume an existing upload |
| PUT /edition-files/:id/parts/:n | file.manage | raw body, `partSize` is 5 MiB, streamed to storage multipart; resending a part is safe |
| GET /edition-files/:id | file.manage | state, uploadedParts (part numbers), progress (0-100: share of pages whose text is read or that failed; at most 99 until READY), pagesRead (successful reads), issues (code, severity, message, messageHi, page) |
| POST /edition-files/:id/complete | file.manage | checks size, checksum and type signature, moves to CHECKING and enqueues `edition.prepare` |
| POST /edition-files/:id/cancel, /retry | file.manage | |
| GET /edition-files/:id/pdf, /pages/:n/preview, /pages/:n/thumb | scoped edition access | staff preview of a validated PDF, including a replacement for a LIVE issue; `private, no-store`; Range for the PDF |
| POST /edition-files/:id/preview-link | scoped edition access | `{kind:"pdf"}` or `{kind:"preview" \| "thumb",page}` → `{data:{url,expiresAt}}`. Valid for five minutes and bound to the requesting session and exact asset. |
| GET /edition-files/:id/preview-link | scoped edition access | Open the returned URL in the same signed-in session. Expired tickets and inaccessible files return 404. |
| POST /editions/:id/cover | file.manage | `{pageNumber, expectedVersion}`; defaults to page 1; the page must exist in the file awaiting approval (`fileId` above), and that file must be READY |
| POST /editions/:id/approve | approval.grant | `{fileId, sha256, clearedWholeFile: true, expectedVersion}`; the approval binds to file hash, dates and cover; changing any of them voids it |
| POST /editions/:id/release | publication.publish | Needs a valid approval and sets LIVE with `releasedAt`. A correction also requires publication.correct. The approve and release requests can both include `stories:[{id,revisionId,expectedVersion}]`. Approval binds the selected copies and hashes. Release requires the exact selection and publishes the PDF and those stories in one transaction. |
| POST /editions/:id/withdraw | publication.withdraw | `{reason}`; PDF, pages, page text and search results stop at once |
| GET /editions, /editions/:slug, /editions/current | public | LIVE only; never file keys, notes or approval data |
| GET /editions/:slug/pages/:n/preview, /thumb, /editions/:slug/pdf, /editions/:slug/cover | public if LIVE, else revision.view | streamed |

An `edition.prepare` job that dies leaves its file REJECTED with issue `PREPARE_FAILED`. A legacy edition with no `pdfUrl` and no released file is hidden from readers.

Edition reads and private file previews require scoped `revision.view`, `edition.manage`, `file.manage`, `extraction.run`, `proof.work`, `draft.prepare` or `edition.assign`. An assigned story review grant is for story revisions. Production assignments cover the issue and its files, import runs and candidates, subject to each operation's permission. A production operator can still work on a legacy issue they created until it has an explicit assignment history. Staff without access to an issue get 404.

### Print intake

- Create or edit an issue with optional `expectedPages` (1–200). Preflight rejects a different PDF page count. Missing and repeated print labels, and a possible month mismatch, are warnings.
- The existing multipart routes accept PDF and ZIP up to 500 MiB, QXP/QXD up to 1.5 GiB, and UTF-8 TXT up to 5 MiB. The server checks the extension and the bytes. Optional `intakeMetadata` accepts `quarkVersion`, `operatingSystem` and `layout`.
- An uploaded source stays `QUARANTINED` until validation finishes. File status returns `kind`, `validation`, `scanStatus` and `exportForId`. A client can call `POST /edition-files/:id/interrupt` with `file.manage` to retain uploaded parts. Sending the same file declaration and checksum resumes it.
- A validated Quark source starts a `NEEDS_EXPORT` import. Create its PDF upload with `exportForId` set to the Quark file ID on the same issue. Completing the upload puts the waiting run into `PREFLIGHT`. A valid PDF continues automatically on that run ID and the Quark source becomes `ARCHIVED`. Rejected exports return the run to `NEEDS_EXPORT`. A validated standalone PDF or ZIP starts extraction automatically.
- `PATCH /edition-files/:id/page-labels` requires `file.manage`. Send `{expectedVersion, pages: [{pageNumber, printLabel}]}`. Labels may be null. They must be unique within the file. Staff views return `printLabel` on pages and `importId` for the most recent run of each file. Extraction uses the saved map for continuation references.
- Staff can inspect a validated PDF during preparation. Once built, its separate PDF derivative is served for clearance. Release binds the derivative hash along with the immutable source and approval fields. Existing published files retain their legacy serving behavior.
- `POST /imports/:id/pause` and `/resume` require `extraction.run`. The worker retains completed pages. `POST /imports/:id/manual` with `{reason}` opens a partial run for review or queues assembly of available pages for a blocked run.
- `POST /imports/:id/stories` requires `proof.work` and takes `{pageNumber, title, text}`. It creates a manual candidate on an existing page for review. `POST /candidates/:id/link` takes `{expectedVersion, articleId}` and requires `proof.work` on the issue, `revision.view` and `article.classify` on the story, plus `publication.correct` for a live story. Missing, hidden and binned stories return the same 404. This adds page citations without overwriting existing citations or copy.
- Extracted blocks expose staff-only provenance with the source hash, original text, OCR version, normalized polygons and page transform. `UNREAD_AREA` includes a boxed warning even if the page has other finished items.

`GET /editions/current` returns `{current, latest, isLate}` by issue dates in Asia/Kolkata. Legacy editions that already have `pdfUrl` are backfilled LIVE and keep using it.

## Directory uploads
`POST /upload/pdf?folder=directory` (settings.manage, multipart field `file`) returns `{url}`. Only `folder=directory`; the bytes must start with `%PDF-`; anything else is 400 VALIDATION. These PDFs are still public objects, unlike issue files. Issue PDFs go through `POST /editions/:id/files`.

## Opt-in directory and subjects

| Method and path | Access | Notes |
|---|---|---|
| GET /directory/listings?q=&page= | Public | `{data,hasMore}`. Each result has `slug`, `kind`, approved `fields` and optional `photo`. |
| GET /directory/listings/:slug, /directory/listings/:slug/photo | Public | Checks state, consent dates and revocation on every request. The photo also needs current media rights. Private and expired listings return 404. |
| GET /admin/listings?q=&page= | settings.manage | Staff view with consent record, version and available actions. |
| PUT /admin/listings/:slug | settings.manage | Save a draft with `slug`, `kind`, `fields: [{field,value,approved,assetName?}]`, and `consent: {purpose,evidence,at,expiresAt}\|null`. Use `expectedVersion: 0` to create. |
| POST /admin/listings/:slug/state/:state | settings.manage | `{expectedVersion,reason?}`. DRAFT → REVIEW → LIVE. REVIEW can return to DRAFT. WITHDRAWN requires a reason. Returning from WITHDRAWN or EXPIRED opens a draft and clears its previous consent. |
| GET /admin/listings/:slug/requests | settings.manage and submission.manage | Open LISTING submissions referencing this slug, within the staff member's inbox access. |
| GET /subjects?kind=&q=&page=, /subjects/:kind/:slug?page= | Public | People, organisations, places, topics and communities with live stories. Previous and merged slugs return 308 to the current page. |
| GET /admin/subjects/options?kind=&q=&page= | draft.create, draft.edit, article.classify or settings.manage | Active names for story editing and merge selection. |
| GET /admin/subjects?kind=&q=&page= | settings.manage | Staff view, including hidden names, affiliations and directly linked story counts within access. |
| GET /admin/subjects/export?kind=&q=&page= | settings.manage or analytics.aggregate.read | CSV with up to 1,000 rows per page. Analyst exports use published stories within the analyst's scope. |
| POST /admin/subjects, PUT /admin/subjects/:id | settings.manage | Save name, slug, aliases, optional English name and introduction, place type, parent, visibility and order. A person can have dated affiliations with private evidence. Use `expectedVersion: 0` to create. |
| GET /admin/subjects/:id/merge/:targetId | settings.manage | Merge impact within staff access, with both versions. |
| POST /admin/subjects/:id/merge, POST /admin/subjects/merges/:id/undo | settings.manage | Merge takes `{targetId,expectedVersion,targetVersion}`. Undo takes `{expectedVersion}` for the source. Original story links stay available for undo. |

Story creation and draft saves accept `subjectIds`. The names linked to the live revision appear on the public story.

## Stories
| Method and path | Permission | Notes |
|---|---|---|
| GET /articles?page=&limit=&skip=&take= | public | `{data, total, page, limit}`; `limit` and `take` are capped at 100 (use `total` to page); negative or non-numeric values are 400. `order=published` sorts by release time, newest first. `recent=true` keeps stories first published in the past 48 hours. |
| POST /articles | draft.create | Creates Article plus revision 1 as DRAFT. The usual story command result is `{id,version,slug,revisionId,state,contentHash,publication}`. |
| PUT /articles/:id | draft.edit; publication.publish for `isHighlighted`, `score` | placement only: `{editionId?, pdfPageNumber?, standalone?, isHighlighted?, score?, expectedVersion?}`; also needs publication.correct to move a live story. Title, text, tags and `isPublished` are refused |
| DELETE /articles/:id | draft.edit | Moves a never-released story to the bin; accepts `{expectedVersion?}`. |
| PUT /articles/:id/draft | draft.edit | Autosave; `{title,excerpt,content,author,featuredImage,imageAlt,imageCredit,imageCaption,regionIds,communityIds,categoryIds,expectedVersion}`. If the working revision is outside DRAFT and CHANGES_REQUESTED, saves to a new DRAFT. |
| GET /admin/articles | revision.view on each row | `{data,staff,counts,total,page,limit,nextCursor}`. See filters below. |
| GET /admin/articles/:id | revision.view | Working and live revisions, page links, assignments, `needsOwner`, annotations, blockers and `allowedActions`. |
| GET /admin/articles/:id/revisions | revision.view | history with actor and time |
| GET /admin/articles/:id/impact | revision.view | Counts of revisions, annotations, active assignments, page links and references from candidates, reader submissions and events, plus `released`, `purgeAfter` and `retentionPending`. |
| GET /admin/articles/edition-options | scoped story or edition view | `{data:[{id,title}]}` for queue filtering. |
| GET /admin/articles/assignment-options?ids= | article.assign | Comma-separated story IDs (1 to 30). Returns `{data:{AUTHOR,EDITOR,REVIEWER}}`, each a list of `{id,name}` eligible for the selected stories. |
| POST /articles/:id/assignments | article.assign | `{userId,role,dueAt?,note?,expectedVersion}`. Roles are AUTHOR, EDITOR and REVIEWER. |
| DELETE /articles/:id/assignments/:assignmentId | article.assign | `{expectedVersion}`; ends the assignment. |
| GET /admin/articles/saved-filters | revision.view | This user's `{data:[{id,name,query}]}`. |
| POST /admin/articles/saved-filters | revision.view | `{name,query}`; saves or replaces the named filter for this user. Filter keys are the queue's search, filter and sort parameters. |
| DELETE /admin/articles/saved-filters/:id | revision.view | Removes this user's filter and returns `{data:{ok:true}}`. |
| POST /articles/bulk | permission on each item | `{items:[{id,expectedVersion}],action}` (1 to 30 distinct stories). Action is `{kind:"assign",userId,role,dueAt?,note?}`, `{kind:"tag",regionIds?,communityIds?,categoryIds?}`, or `{kind:"submit"}`. Assign needs article.assign; tag adds to existing tags and needs article.classify and draft.edit; submit uses the usual review permissions. Results are `{data:[{id,ok,version?,error?}]}`. |
| POST /articles/:id/annotations | revision.annotate | `{revisionId,expectedVersion,field,kind,quote?,text,replacement?,blocking?}`. Suggestions require a replacement, which may be empty. |
| POST /articles/:id/annotations/:annotationId/decision | suggestion.resolve; draft.edit for ACCEPTED | `{expectedVersion,state}`. An OPEN comment can be RESOLVED. An OPEN suggestion can be ACCEPTED, REJECTED or RESOLVED. |
| POST /articles/:id/duplicate | draft.edit | `{expectedVersion}`; copies the working content, tags and page links into a new private draft with a new ID and slug. |
| POST /articles/:id/restore | draft.edit | `{expectedVersion}`; restores a story from the bin. |
| POST /articles/:id/purge | article.purge and recent sign-in | `{expectedVersion,confirmation}`; type the current slug. Only never-released stories in the bin for 30 days with no candidate, submission or event references can be purged. Returns `{data:{ok:true}}` and records an audit event. |
| POST /articles/:id/slug | publication.correct | `{expectedVersion,slug}`; reserves the old slug as an alias. Published aliases redirect to the current slug with 308. |
| POST /articles/:id/restore-revision | draft.edit | `{revisionId}` copies into a new DRAFT |
| POST /articles/:id/submit, /request-changes, /reject, /approve | draft.submit or approval.request; approval.grant | reason required for the middle two; approve stores the content hash |
| POST /articles/:id/schedule, /unschedule | publication.schedule | `{publishAt, correctionNote?}`; note required if the story is live. The job re-checks permission, text and blockers; on failure the revision returns to APPROVED with `reason` |
| POST /articles/:id/release | publication.publish; publication.correct if already live | `{revisionId, contentHash, correctionNote?}`; note required when correcting |
| POST /articles/:id/withdraw | publication.withdraw | `{reason}` |
| POST /articles/:id/publish-now | approval.grant and publication.publish | solo owner: submit, approve and release in one transaction, each step audited |
| PUT /articles/:id/pages | article.classify | `{links: [{editionFileId, pageNumber, regions?: [{x,y,w,h}]}]}`; 0..1 page fractions; needs publication.correct if live. Releasing a replacement file marks old links unverified |
| GET /media/:name | Public while a live story shows it; otherwise scoped access to a story that uses it, or the uploader for a still-unattached picture | Checks access before opening the object, including for HEAD, Range and conditional requests. 404 for an inaccessible picture; `private, no-store` for previews. |
| POST /upload/image | media.upload | JPEG, PNG or WebP up to 15 MB; re-encoded to WebP, metadata stripped; returns `{url: "/api/media/{uuid}.webp"}` |

Queue filters are `q` (working title, author, body or summary), `state`, `mine=true`, `assignee`, `editionId`, `categoryId`, `communityId`, `regionId`, `createdFrom`, `createdTo`, `updatedFrom`, `updatedTo`, `sort=updated|created|oldest|title`, `page` or `cursor`, and `bin=true`. Dates are ISO datetimes with inclusive starts and exclusive ends. Pages hold up to 30 results. Counts apply the other filters and access scope across the queue. The creator is associated with their own draft, and additional access requires a matching role and scope. Assignment rows for inactive staff remain visible to authorized staff with `needsOwner`.

Annotation fields are `title,excerpt,content,author,imageAlt,imageCredit,imageCaption`. Acceptance uses the normal versioned draft save. A missing or ambiguous quote, changed whole field, or superseded base revision returns 409. An open blocking suggestion stops approval with an `OPEN_SUGGESTIONS` blocker containing `count`. Review notes and assignments are staff-only.

The public list reads the released copy, including legacy rows marked published without revision pointers. Captions follow the live revision and change on release of a correction. Withdrawal returns HTTP 410 on the website and API without the title or text. HTML is sanitised on write and again on render. A page link to an unreleased issue is omitted from public responses. Other approval blockers cover missing title, missing body, missing alt text and unverified page links, with `code,message,messageHi`.

Story withdrawal also blocks linked public print files and their page images, clips and cleared search text. The issue record can stay in the archive with `printAvailable:false`. A corrected upload can replace the blocked file after approval. The staff story impact route and issue detail show counts before removal. Copies previously downloaded or served from legacy object URLs require separate follow-up.

## Search
`GET /search` accepts `q`, `type` (story, issue, page, person, organisation, place, topic, community, event or directory), `from`, `to`, `year` (YYYY), `month` (YYYY-MM), `person`, `organisation`, `category`, `community`, `place`, `region`, `sort` and `cursor`. Names in the filters use slugs. `issue` limits results to pages or, with `type=story`, to stories from one issue slug. The response is `{data:[{type,title,snippet,matches,url,date,editionLabel?,pageNumber?}],highlights,nextCursor}`. `matches` is `[[start,end]]` into `snippet`. `highlights` contains spellings for marking source text.

`GET /issue-text/:slug/:page` returns `{data:{text,printLabel}}` for a cleared page of the live file. A missing clearance returns 404. Staff use `GET /admin/issue-text/:id/:fileId/:page` to compare extracted and cleared text and `PUT` with `{expectedVersion,publicText,printLabel}` to save clearance. A null `publicText` withdraws the clearance. Both staff routes require scoped `approval.grant` and issue access. Search and the HTML reader use the cleared text.
Live articles and page text of LIVE editions only, checked at query time by join, not by a copied flag. NFC-normalised Hindi, `pg_trgm`, every word must match, and a small alias table (`SearchAlias`) for name spellings (अग्रवाल, Agarwal, Aggarwal). Snippets are plain text with match ranges, not HTML.

## Jobs and the Python worker
Claim: `SELECT ... FOR UPDATE SKIP LOCKED` on QUEUED jobs whose `runAfter` has passed, or RUNNING ones whose lease expired. Lease 120 s, heartbeat every 30 s, backoff 30 s x 2^attempts, DEAD after `maxAttempts`. Every completion checks that `leasedBy` is still this worker. Node handles `article.release`; Python handles `edition.prepare` and `import.page`, `import.assemble`.
- `edition.prepare {fileId}`: download, preflight, render previews and thumbs, upload them, insert `EditionPage(fileId, pageNumber, widthPt, heightPt, rotation, textContent, textQuality, state)`, then set READY or REJECTED with `issues`. Pages are upserted, so a retry is safe. A failed page is marked FAILED and the file can still be READY with warnings.
- The worker DB login writes only to `Job`, `EditionFile` (state, checks), `EditionPage`, `ImportRun`, `ImportPage`, `Candidate`, `CandidateBlock`.

## Extraction and proof desk (M4)
All routes need a signed-in staff session (MFA done), answer `{data}` with `Cache-Control: private, no-store`, and are scoped to the issue. A production operator can work on assigned issues. All writes accept `Idempotency-Key`.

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
| POST /candidates/:id/link | proof.work, revision.view and article.classify, plus publication.correct on live stories | `{expectedVersion, articleId, articleVersion?}`; returns the linked candidate |
| POST /candidates/merge | proof.work | `{candidates: [{id, expectedVersion}]}` (2 to 50); returns the new candidate |
| POST /imports/:id/drafts | draft.prepare | `{items:[{id,expectedVersion}]}` (1 to 1,000). The legacy `{candidateIds}` (1 to 100) requires verified stories. |
| GET /candidates/:id/proof | proof.work | undo availability, visible comparisons and any current region OCR result |
| POST /candidates/:id/proof | proof.work, and extraction.run for OCR | `{expectedVersion,action,...}`. Geometry uses `draw` (pageNumber, bbox), `box` or `crop` (blockId, bbox). `detach` and `ocr` take blockId. `relink` also takes targetId and targetVersion. `apply-ocr` takes blockId and jobId. `resolve` takes code and reason. `restore` needs a reason. `ad`, `story` and `undo` take no additional fields. |
| POST /candidates/:id/reconcile | proof.work; draft.edit and article.classify for revision, plus publication.correct on live stories | `{expectedVersion,decision,reason}` for separate or ignore. Revision takes articleId, articleVersion and optional priorId in place of reason. |

### Shapes
```
RunListItem  {id, editionFileId, state, engineVersion, createdAt, updatedAt,
              pageCount, pagesDone, failedPages: [n], counts}
Run          {id, editionFileId, editionId, state, engineVersion, createdAt, updatedAt, counts,
              pages: [{pageNumber, state, error, counts}],
              proofCounts: {missing, sensitive}, candidates: [Candidate without blocks plus firstLine, wordCount, crop, reasons]}
Page         {runId, runState, editionFileId, pageNumber, pageCount, state, error, stats,
              widthPt, heightPt, image: {preview, thumb},   // paths under the API base, need the session
              counts, candidates: [Candidate]}              // every one with a block on this page
Candidate    {id, runId, state, kind, title, byline, confidence, flags, order, articleId,
              version, touchedAt, sourceIds, pages: [n], blocks: [Block]}
Block        {id, pageNumber, bbox: [x0, y0, x1, y1], role, text, transcript, detached, source, confidence, order}
counts       {total, needsReview, unresolved, ads, verified, excluded, drafted}
flag         {code, message, messageHi, page?}
Drafts       {runId, state, drafts: [{candidateId, articleId, slug, created, missingImages}]}
```
`bbox` is in fractions of the page, origin top left. `counts` leave out SPLIT, MERGED and SUPERSEDED rows. `unresolved` counts UNCERTAIN items still in NEEDS_REVIEW. `ads` counts AD items. The run includes history rows, while a page only includes current items. A candidate's `blocks` include those on other pages.

### Rules
- Start: the file must be READY (409 BLOCKED). An open run, including a paused or blocked one, prevents a second run on the same file (409 CONFLICT, `details.runId`).
- `expectedVersion` is required on every candidate write; a mismatch is 409 CONFLICT with `details.currentVersion`. A move the state table does not allow is 409 ILLEGAL_TRANSITION. Nothing on a CANCELLED run can change (409 BLOCKED).
- Page stats include `sectionHeader` when extraction identifies the printed section banner. A new draft starts with the recognised topic tags from its attached pages. Editors can change the tags on the working revision.
- PATCH only while NEEDS_REVIEW: reopen a VERIFIED or EXCLUDED item first. Changed block text gets `source: MANUAL`. A blank `title` or `byline` clears it. Changing a block's text does not change `title`.
- Exclude stores the reason as a flag `EXCLUDED_BY_STAFF`; reopen removes that flag.
- Split takes some of the item's blocks and leaves at least one in the first part. The first part retains any hand-entered title and byline. The parts otherwise take titles and bylines from their own blocks. Merge keeps the listed order. Joining an uncertain part to a story keeps the story's kind, title and byline where available. Other mixed kinds become UNCERTAIN. Split and merge results are NEEDS_REVIEW, and `sourceIds` names the originals.
- Drafts: versioned items may include clean stories awaiting review. Any stale item rejects the whole batch. Legacy IDs must be VERIFIED STORY items, or nothing is made: 409 BLOCKED with `details: [{candidateId, code: NOT_VERIFIED|NOT_A_STORY, message, messageHi}]`. An id already drafted returns its article with `created: false`. Makes a DRAFT article with prose from BODY blocks, summary from DECK, headline and byline from the candidate, and page links and regions. Unresolved doubtful headlines and incomplete endings require a proof decision before drafting or release. The run must be REVIEW_READY, PARTIAL or COMPLETED. A REVIEW_READY run becomes COMPLETED once review is complete and every verified story has a draft.
- A new run keeps its own candidates. A verified candidate matches an earlier draft by issue, printed page and normalized headline and body fingerprint. It becomes LINKED and returns `created:false`. The article ID and slug are null unless the caller may open the draft.
- Proof changes keep their lineage and can be undone after a reload while the affected records still match the change. Critical checks need a reason before release. Staff page references from replaced files remain visible as archived evidence. A verified reference to the replacement file clears the page-link blocker for that issue.
- Drafts take the story's `IMAGE` crops in block order. The first becomes `featuredImage` and its following printed caption becomes `imageCaption`. Other cropped pictures are added after the body with their following captions. Captions without a copied picture stay in proof. Alt text is left empty, so `MISSING_ALT` blocks release until staff write it. `missingImages` counts pictures that could not be brought (0 when `created` is false).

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

## Editable site content (S5)

Website settings use the global `site.manage` permission. ADMIN and the assignable `site_editor` preset (वेबसाइट संपादक) have it. The preset also has `media.upload`. All desk routes require a live staff session with MFA satisfied. Commands recheck session and permission inside the transaction, including on idempotent replay. The website permission grants access to private drafts and evidence. The public API never sends revision authors, evidence or storage keys.

| Method and path | Access | Contract |
|---|---|---|
| GET /site | Public | Live `home, menus, footer, notice, social, seo, publication`, with `asOf` (Unix milliseconds) and `homeIsDefault`. Missing settings are omitted, and an inactive notice is null. |
| GET /site/pages/:key | Public | `{slug,title,body,seo}` for a live page within its publication window. Missing, draft and expired pages return 404. |
| GET /site/collections, /site/collections/:key | Public | Visible collections with their category, community, region and tag associations, in display order. |
| GET /site/galleries, /site/galleries/:key | Public | Published galleries in visible collections. List accepts `collection` and `limit`. Detail adds ordered `items`. Gallery images include `url, caption, credit, alt, focalX, focalY`. |
| GET /site/videos | Public | Published video cards. Each contains `slug,title,youtubeId,source,poster,subtitles`. Supports `limit`. |
| GET /site/timeline, /site/team | Public | Confirmed entries. Timeline accepts `limit`. Picture and photo use the gallery image shape. |
| GET /admin/site/documents/:key, /admin/site/pages/:key | site.manage | `{version,revisions}`. Revisions include `id,version,payload,state,activateAt,deactivateAt,authorId,createdAt,scheduleError`. History is newest first, up to 50 revisions. A new key starts at version 0. |
| PUT /admin/site/documents/:key, /admin/site/pages/:key | site.manage | `{expectedVersion,payload}` saves a new draft and returns `{version,revision}`. A new draft cancels pending activation for the same key. |
| POST /admin/site/{documents,pages}/:key/preview | site.manage | `{payload}` returns the validated, sanitised payload without saving it. |
| POST /admin/site/{documents,pages}/:key/{activate,rollback} | site.manage | `{expectedVersion,revisionId,activateAt?,deactivateAt?}`. Activate takes an unscheduled draft. Rollback takes a historical copy. Both create a new revision and return `{version,revision}`. |
| GET /admin/site/pages, /admin/site/options | site.manage | Page slug search with `q`, or taxonomy and collection choices for the desk. |
| GET /admin/site/{collections,galleries,videos,timeline,team,tags} | site.manage | Search with `q` and page with `page`. Returns `{data,page,hasMore}`, 30 records at a time. |
| PUT /admin/site/{collections,galleries,videos,timeline,team,tags}/:key | site.manage | Save a record using the fields below. Use `expectedVersion: 0` to create and the current version to edit. Timeline and team use key `0` to create, then the numeric ID. Tags are keyed by slug and accept only `{name}`. |
| GET /admin/story-tags | site.manage, draft.create or draft.edit | Tag choices `[{id,name,slug}]` for the story editor. Story create and draft saves accept `tagIds`. Public story lists accept `ids` (comma-separated IDs) and `collection` (a visible topic slug), and return tags from the live story. |
| GET, POST /admin/site/links | site.manage | GET returns `{status,result}`, where the latest completed result is `{id,createdAt,checked,broken:[{source,href}]}`. POST takes `{}` and returns 202 after queuing a check. It resolves site routes and current slugs without making HTTP requests. |

The document schemas reject extra or nested fields. Home accepts `{blocks,stories}`. The optional `stories` array defaults to empty and holds up to 20 ordered circles with `label,hidden,storyIds,cover`. Labels are unique and at most 40 characters. Each circle holds up to 15 ordered story IDs. The cover is an image asset name or null to use the first eligible story photo. Public home settings omit hidden circles, unavailable story IDs and circles left empty. Unavailable covers are cleared. Blocks have `type,title,hidden,pinnedIds,expiresAt,limit,fallback,collectionSlug,feed`. Feed is `communities` or `regions` for legacy topic feeds. An explicit visible collection can also supply a topic feed. Fallback is `latest` or `hide`. Latest fallback repeats a story only when a block would otherwise be empty and no unseen story remains. Menus accept `{groups:[{label,fullOnly?,items:[{label,href}]}]}`. Footer adds `description`. Menu and footer links are site paths. Social links use `{links:[{label,href}]}` with HTTPS URLs. Notice uses `{text,start,end}`. SEO uses `{title,description,shareText,picture}`. Publication uses `{title,description,details,tagline?}`. The optional tagline is at most 300 characters. A page uses `{title,body,seo}`; `body` and publication `details` use the story HTML allowlist.

Activation archives the preceding live copy. A delayed activation stays private until the `site.activate` job checks the author's current grant and the revision's content and dependencies again. An expired or blocked request leaves the preceding live copy alone. Public reads check the current live revision IDs and the time window on every request. Parsed document payloads are cached on the server for 30 seconds by immutable revision ID. A newly live ID takes effect on the next read. About, privacy, correction policy and publication details start as empty drafts.

- Collections accept `label,type,intro,order,hidden,emptyText,categoryIds,communityIds,regionIds,tagIds`. Types are TOPIC, KRANTIKARI and GALLERY.
- Galleries accept `title,collectionSlug,coverName,state,items:[{assetName,caption}]`. Videos accept `title,youtube,state,fileName,posterName,subtitlesName`. Their states are DRAFT, PUBLISHED and HIDDEN. MP4 video requires a poster and accepts optional VTT captions. A YouTube URL is reduced to its ID. The player opens a `www.youtube-nocookie.com` frame only on reader action.
- Timeline accepts `date,title,text,pictureName,evidenceName,evidenceText,confirmed`. Date is an ISO day or four-digit year. Confirmation requires evidence text. Team accepts `name,role,from,to,photoName,bio,order,confirmed`. Dates are optional ISO days or years. Both records retain who confirmed them and when.

### Media library

| Method and path | Permission | Contract |
|---|---|---|
| GET /admin/media | site.manage | `q,kind,state,page`. State is `active,archived,expired,revoked,all`. Returns `{data,total,page}`. |
| GET /admin/media/:name/usage | site.manage | Story, document revision, gallery, video, achievement and team references. Stories outside the caller's access are represented by `hiddenStoryCount` only. |
| POST /admin/media | site.manage and media.upload | Multipart `file,format`. Formats are `image,video,subtitles,evidence`. Images use the existing WebP pipeline, video is MP4, subtitles are WebVTT and evidence is a private PDF. Returns 201 with `{url,data}`. |
| POST /admin/media/:name/replace | site.manage and media.upload | Same multipart fields plus `expectedVersion`. Keeps the reader URL and stores a new file version of the same kind. |
| PATCH /admin/media/:name | site.manage | `{expectedVersion,alt,caption,credit,rights,rightsExpiresAt,focalX,focalY,tagIds}`. Focal coordinates are fractions in the range 0–1. |
| POST /admin/media/:name/{archive,restore,revoke} | site.manage | `{expectedVersion}`. Archiving is reversible. Revocation is permanent. |
| GET /media/:name | Public when used by live content, otherwise authorised staff or an authorised story editor | Checks access and rights on every delivery. Revoked assets return 404 and their references are removed from public response projections. MP4 supports single-byte-range requests. No public response caches the file stream. |

Existing story image uploads keep their existing response shape. Site reads, previews, library uploads and link-check requests have separate rate-limit buckets. The library accepts 15 MiB images, 1 MiB captions and up to 60 MiB MP4 or evidence PDFs.

## Dashboard, checks and recovery (S7)

All routes below `/admin` require a live staff session and satisfied MFA. Dashboard and notifications are available to every staff role. Other views apply the permissions below, including object scope. Operations requires ADMIN and uses the owner-only `ops.manage` permission. Settings changes, recovery and notification writes recheck the live session in their transaction.

| Method and path | Access | Contract |
|---|---|---|
| GET /admin/dashboard | Staff | `{data: {tasks?,approvals?,due?,names?,jobs?,rights?,calendar?,workload?,filters?,activity?}}`. Each returned block has `{data}` or `{error}`. Counts and links use current rights. Names are OCR bylines awaiting a human check. Due issues use the configured monthly start day and Indian time. The calendar runs Monday through Sunday in Indian time. |
| GET /admin/changes | audit.read | `actor` is an account ID, `action` matches work keys, `object` matches a type or numeric ID, `q` searches action and object, `from,to` are inclusive Indian calendar dates, and `before` is the page cursor. Returns `{data,before}`. |
| GET /admin/changes/:id | audit.read | `{data:{id,actorId,action,resourceType,resourceId,occurredAt,diff}}`. Diffs include structured state, field and ID changes that can safely be shown. Private reasons, free text, contacts, hashes and tokens are omitted. |
| GET /admin/changes/export.csv | audit.read | Same filters without pagination. Audits a successful export. UTF-8 BOM and spreadsheet-safe fields. Narrow the date range if it exceeds 10,000 records. |
| GET /admin/checks | Per tab | `kind=alt\|rights\|consent\|links`, `page`. Returns `{data:[{id,label,detail,href}],next,checkedAt?}`. Alt uses `revision.view`. Rights and the latest link report use `site.manage`. Consent uses scoped `event.manage`. Start a fresh link check with the existing site links route. |
| GET /admin/restore | Per tab | `kind=story\|issue\|event\|media`, `page`. Returns scoped `{data,next}` with impact, dates, current version, desk link and a direct action when available. Stories require `revision.view` and editing, purge or publication rights. Issues require issue access and publication rights. Events use `event.manage`, media uses `site.manage`. |
| POST /articles/:id/release | publication.publish | The existing route also accepts `{restore:true,expectedVersion}` for a withdrawn story. It republishes the previously released and approved revision after checking its content and release blockers. A legacy story without such a revision needs approval in the story desk. |
| GET /admin/operations | ops.manage | Settings, day usage, typed flag keys, worker heartbeats, cache size and sample time, database-recorded storage bytes and counts of unknown sizes by prefix, backup status, and an empty provider list. The `health` object includes `issueDueSince`, `overdueStories`, `staleJobs`, `waitingJobs`, `overduePublications` and `missedPublications`. Database sizes can omit legacy files and generated issue derivatives. |
| GET /admin/operations/retention | ops.manage | Dry run. Returns `{data:{submissions,entries,minors}}` with eligible counts at the time of the request. |
| GET /admin/operations/jobs | ops.manage | `state,kind,before`. Returns `{data,before,counts}`. Includes safe error summaries and age in seconds, excludes payloads and private paths. |
| POST /admin/operations/jobs/:id/:action | ops.manage | `retry` or `cancel`, body `{confirmation}` with the job ID as text. Only dead jobs can change state through this route. A retry requeues the same job and clears its attempts. |
| GET /admin/operations/orphans | ops.manage | `after` cursor. Returns `{data:[{name,createdAt}],after}`. Lists old unreferenced media records, followed by media objects without a record. A storage page may be empty with another cursor. |
| POST /admin/operations/orphans/:name/purge | ops.manage | `{confirmation}` must equal the full media name. Returns 202 after queueing. The worker rechecks references and the storage modification time before deleting. Every existing object must be older than seven full days. |
| PUT /admin/operations/settings | ops.manage | `{version,issueDay,ocrWorkers,cacheDays,cachePruneLimit,dailyExtractionJobs,publicAnalytics,cmsNotifications,analyticsDays?}`. Issue day 1–28, OCR threads 1–8, cache and analytics age 1–365 days, limits 1–10,000. Omit `analyticsDays` to keep the current value. The daily extraction cap counts pages queued and manually requeued. |
| POST /admin/operations/cache/prune | ops.manage | `{limit}` up to the configured limit. Returns 202. The extraction worker removes up to this many files older than the configured cache age. |
| GET /admin/notifications | Staff | `{enabled,unread,data,preferences}`. Lists up to 50 visible notices, unread first, with explicit per-kind settings. Visibility is rechecked against current rights. |
| PATCH /admin/notifications/:id | Recipient | `{read:boolean}`. An unavailable or inaccessible notice returns 404. |
| PUT /admin/notifications/preferences/:kind | Staff | `{enabled:boolean}`. Kinds are `ASSIGNED,RETURNED,APPROVED,JOB_FAILED,SCHEDULE_FAILED`. Delivery stays in the CMS. |

See [operations recovery](operations-recovery.md) for the local backup and restore process.

## Reader analytics (S7)

`POST /analytics` accepts same-origin JSON without a session cookie and returns 204. It has a separate in-memory rate limit of 90 requests per minute per client address, per API process. DNT and GPC requests do not count. The aggregate store has date, metric, subject type, subject ID and count. It stores no session or device ID, cookie, client address or user agent. Returning readership uses an on-device yes/no flag and contributes once per browser tab session. Browser intake accepts these shapes.

| Metric | Extra fields |
|---|---|
| issue_open, download | `issueId` |
| page_read | `issueId,page` |
| story_read | `storyId` |
| share_click | `target=story\|issue,id,channel=whatsapp\|native\|copy`. Counts clicks. |
| empty_search | `term`. Normalises case, space and Unicode. Drops terms containing @ or over six digits, including non-ASCII digits. |
| returning_readership | `returning:boolean` |

Reader events for unavailable content do not count. Submission and correction totals are recorded by their domain commands. Empty-search rows with a daily count below five are omitted from reports and exports. A daily job removes totals older than the configured `analyticsDays` (365 by default).

`GET /admin/analytics?from=&to=&page=` requires `analytics.aggregate.read` and returns `{from,to,page,data,next,totals}`. Dates are inclusive Indian calendar days, with the last 30 days as default. `GET /admin/analytics/export.csv` uses the same permission and dates and audits the filtered CSV export. Narrow the date range if it exceeds 10,000 rows.

## Distribution API v1

| Method and path | Access | Response |
|---|---|---|
| GET /v1/feed | Bearer feed token | `{data,nextCursor,changeCursor}`. Live stories followed by live issues, each in ascending ID order. Start without a cursor. A null `nextCursor` ends the list. |
| GET /v1/changes | Bearer feed token | `{data,nextCursor,hasMore}`. Changes strictly after the supplied cursor, in journal order. Each has `cursor,kind,action,occurredAt,item`. An empty poll returns the supplied cursor. |
| GET /admin/feed-tokens | ADMIN and recent sign-in | `{data:[{id,label,scope,createdAt,revokedAt}]}`. |
| POST /admin/feed-tokens | ADMIN and recent sign-in | `{label,scope}` → 201 with token metadata and `token`. Supply an idempotency key. Reusing it returns 409. |
| DELETE /admin/feed-tokens/:id | ADMIN and recent sign-in | Returns the updated token metadata. Revocation is permanent. |

The scopes are `STORIES`, `ISSUES` and `BOTH`. Feed reads accept only `Authorization: Bearer <feed-token>`. Feed tokens have no staff access. Unknown and revoked tokens get 401. The secret is displayed once on creation and stored only as a digest. Management uses the same 15-minute reauthentication rules as account management.

Both read routes accept `limit` from 1 to 100 and default to 50. Treat the two kinds of cursor as opaque strings, with a separate checkpoint per feed scope. Both reads return private, non-cacheable responses. They share a limit of 120 requests per minute per IP. Wait for the rate-limit reset before retrying a 429.

Start a full sync by keeping the `changeCursor` from the **first** feed page. Continue with its `nextCursor` until it is null, then consume changes from the saved change checkpoint. This reconciles live updates that happened while listing pages. The live feed includes legacy releases. The journal starts at migration `20261231200000_change_feed`. To replay the journal from its beginning, omit the change cursor or use `0`. Save the returned cursor after applying each page, including when `hasMore` is false. Use `kind` and `item.id` as the object key and the change cursor as the event key.

`PUBLISH`, `UPDATE`, `WITHDRAW` and `RIGHTS_REVOKED` identify the original changes. Event identity, order and time are durable. Each event projects the currently visible copy at read time. A withdrawal event, or any event for an item currently unavailable, carries only `{id,status:"WITHDRAWN"}` as its item. Remove that item and its media from the consumer. For a live item, replace the stored projection and its entire media list. A rights event may remove a single picture while keeping the story or issue available. `CLEARED` describes current publication clearance. Licensing terms are outside the feed. Apply each picture's `expiresAt` locally. After that time the server omits it on every read. Explicit rights revocations, archives and edits that immediately expire a live picture are journaled.

Withdrawing a story can block the print copies that contain it. Each affected live issue gets a `RIGHTS_REVOKED` event and its cover is omitted until a cleared replacement is released.

Story classifications contain region, community, category and tag IDs. Issue classification indicates whether it is a special issue. Live records include canonical URLs, the public title and summary, the latest release time, approved media and a correction flag. A story's `revision` is its released revision ID. An issue's `revision` is the journal ID for its latest editorial release or correction, encoded as a string. Picture rights changes leave the issue revision and correction flag as they were. Legacy issues may have a null revision until their first journaled release or correction. A current issue cover uses the approved public derivative. External legacy pictures without a checked media record are omitted. Private files, notes, contact fields, working revisions and storage data are excluded. Set backend `PUBLIC_SITE_URL` and frontend `NEXT_PUBLIC_SITE_URL` to the same public origin when using a different host.

See [interface examples](api-examples-v1.md) and the [generated API reference](generated/openapi.json).
