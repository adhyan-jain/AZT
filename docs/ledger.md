# AZT implementation ledger

Source: `docs/brief.md`. Rules: `docs/architecture.md`. Section 1 and the preamble are grouped as R1 so every brief line is traceable; sections 2 to 11 are R2 to R11.

A requirement moves to `done` only with a recorded command, its output and the test name. `partial` names what passes and what is missing. `todo` means nothing was verified, not that nothing exists.

**Evidence (2026-12-31).** `B:x` is `backend/test/x.test.ts`: `npx vitest run` in `backend/`, 145 passed; `npm run typecheck` and `npm run rehearse` passed. `W:x` is `worker/tests/test_x.py` at commit 9ab7a87: the test image built from that commit, 109 passed. `F:x` is `frontend/src/lib/x.test.ts`: `npm test`, 14 passed. `./check.sh frontend` (route types, tsc, lint, test, build) passed. Worker tests use invented fixtures, so they say nothing about accuracy on real issues.

**S9 evidence (R9, R10, R5-05, R7-07 and R11-83–90).** Prisma generation, backend typecheck, the generated docs check and 796 database-free Vitest tests passed. The sandbox blocked the guard test's subprocess capture, and its assertions passed from the shell. Frontend route type generation, TypeScript, lint and all 19 test files passed. Postgres tests cover replay, redaction, revocation, retention and cover removal after a story takedown. They typecheck and await execution. The migration rehearsal, browser journeys and mid-import worker crash exercise are pending. See the [distribution contract](api-contract.md#distribution-api-v1), [handover references](run-local.md#generated-api-and-policy-reference), [owner guide](owner-guide-hi.md) and [recovery procedures](operations-recovery.md).

**Columns.** Existing code: a path found by inspection (relative to the repo root), or `none`. Design: a frame in `.local/design/` matched by file name (`1/` reader desktop, `2/` reader mobile, `3/` CMS desktop, `4/` CMS mobile, `5/` States, `6/` Components, `7/` Tokens), or `gap`. The `3/01 Queue` frame is the only name match for the dashboard, inbox and job-health rows, so treat it as provisional. Permission: the role from brief section 5, or `policy`, `system` or `n/a (process)`.

**Milestones.** M1 base, policy and migration. M2 PDF-only publishing, reader, search, share, withdrawal and standalone story. M3 editorial desk, page links, scheduling and corrections. M4 extraction and proof desk. M5 remaining modules. M6 hardening, feed contract and handover docs.

## Counts (computed by script)

| Milestone | done | partial | todo | Total |
|---|---|---|---|---|
| M1 base, policy, migration | 32 | 46 | 64 | 142 |
| M2 PDF-only publishing, reader, search, share, withdrawal, standalone story | 35 | 49 | 96 | 180 |
| M3 editorial desk, page links, scheduling, corrections | 6 | 42 | 36 | 84 |
| M4 extraction and proof desk | 66 | 126 | 83 | 275 |
| M5 remaining modules | 2 | 11 | 294 | 307 |
| M6 hardening, feed contract, handover | 9 | 15 | 67 | 91 |
| **Total** | **150** | **289** | **640** | **1079** |

Entries per section: R1 = 33; R2 = 38; R3 = 190; R4 = 241; R5 = 43; R6 = 189; R7 = 98; R8 = 19; R9 = 114; R10 = 24; R11 = 90. Total entries: 1079.

## R1. Preamble and section 1 (process rules)

_Outside the 2-11 grouping; kept so every brief line is traceable._

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R1-01 | Work in the supplied AZT checkout with the design ZIP; deliver product, migrations, workers, tests and docs; a plan or prototype alone is insufficient | M1 | none | .local/design | n/a (process) | none yet | todo |
| R1-02 | Continue through working vertical slices and preserve user changes | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-03 | No push, production deploy, live-data change, service purchase or real message without separate authorization | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-04 | Build the complete website and editorial CMS in this assignment, including the automated Quark/PDF-to-articles pipeline | M4 | none | n/a | all roles | none yet | todo |
| R1-05 | Website owns raw intake, source conversion, OCR, layout analysis, article extraction, proofing, drafts, metadata and publication | M4 | none | n/a | all roles | none yet | todo |
| R1-06 | Every website operation is reachable from the AZT admin panel | M5 | `frontend/src/app/admin/page.tsx` | 3/01 Queue | ADMIN | none yet | todo |
| R1-07 | A separately deployable background worker inside the AZT project is used for expensive tasks | M4 | none | n/a | Website job | W:jobs 'sigterm_hands_the_job_back' (worker runs as its own process); missing: separate deployment | partial |
| R1-08 | No placeholder services or screens for deferred social automation | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-09 | Readers can share article and issue links (WhatsApp and device share) | M2 | `frontend/src/app/articles/[slug]/page.tsx` | 1/04 Article page 1 story | Public | none yet | todo |
| R1-10 | Readers can watch manually uploaded or embedded videos | M5 | none | 1/09 Gallery | Public | none yet | todo |
| R1-11 | Design ZIP governs appearance; extend it for the extraction workflow where screens are missing | M1 | none | .local/design | n/a (process) | none yet | todo |
| R1-12 | Read frontend/CLAUDE.md, git status and HEAD, migrations, auth, read/write routes, viewer, storage, env examples, tests and deployment assumptions before changing code | M1 | `backend/prisma/migrations/`; `backend/src/routes/`; `frontend/src/app/digital-paper/[slug]/PDFViewerInner.tsx` | n/a | n/a (process) | none yet | todo |
| R1-13 | Run baseline checks and record baseline failures separately from new work | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-14 | Inspect the design ZIP in isolation (nested assets, screenshots, fonts, components, states, responsive variants); treat as untrusted; review before executing; render with rsvg-convert | M1 | none | .local/design (all 7 folders) | n/a (process) | none yet | todo |
| R1-15 | Identify supplied newspaper PDFs, Quark projects, exports and sample photographs separately; owner samples are for local testing only and never copied into tracked files | M1 | `.local/samples/june-2026.pdf`; `.local/samples/july-2026.pdf` | n/a | n/a (process) | none yet | todo |
| R1-16 | Recheck the reference snapshot (master 4219266) against the actual checkout | M1 | `git HEAD revamp/cms-pipeline (4219266)` | n/a | n/a (process) | none yet | todo |
| R1-17 | Confirm existing stack: Next.js App Router, React, Tailwind, react-pdf, Express/TypeScript, Prisma/PostgreSQL, S3 helpers, password and Google auth, VIEWER/ADMIN | M1 | `backend/prisma/schema.prisma`; `backend/src/lib/s3.ts`; `backend/src/routes/auth.ts`; `frontend/src/lib/auth.tsx` | n/a | n/a (process) | none yet | todo |
| R1-18 | Confirm Article, Edition, DirectoryRelease and region/community/category joins exist and are reused | M1 | `backend/prisma/schema.prisma (Article, Edition, DirectoryRelease, Region, Community, Category, ArticleRegion, ArticleCommunity, ArticleCategory)` | n/a | n/a (process) | none yet | todo |
| R1-19 | Check public paths /digital-paper, /epaper, /newspapers, /archive, /articles, /directory, /localities, /about and existing admin paths | M1 | `frontend/src/app/digital-paper/[slug]/page.tsx`; `frontend/src/app/epaper/[slug]/page.tsx`; `frontend/src/app/newspapers/page.tsx`; `frontend/src/app/archive/page.tsx`; `frontend/src/app/articles/page.tsx`; `frontend/src/app/directory/page.tsx`; `frontend/src/app/localities/page.tsx`; `frontend/src/app/about/page.tsx`; `frontend/src/app/admin/` | n/a | n/a (process) | none yet | todo |
| R1-20 | Inspect static JSON, site-data, robots and sitemap for divergent sources of truth and retire the divergence | M1 | `frontend/public/data/articles.json`; `frontend/src/lib/site-data.ts`; `frontend/public/robots.txt`; `frontend/public/sitemap.xml` | n/a | n/a (process) | none yet | todo |
| R1-21 | Retain working parts; prefer a modular application with a durable background worker over a service rewrite | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-22 | Keep a living implementation ledger linking each requirement to code, design, permissions, API, migration, transitions, tests and status; record baseline failures separately | M1 | `docs/ledger.md` | n/a | n/a (process) | none yet | todo |
| R1-23 | Implement immediately after the baseline; persist exact resume instructions, evidence and outstanding work if context runs low | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-24 | Design contract: ZIP controls visual identity, spacing, typography, hierarchy, imagery, components and interaction intent; product rules govern behaviour, data and permissions | M1 | none | .local/design (all) | n/a (process) | none yet | todo |
| R1-25 | Reuse assets only with rights; extract tokens; replace mock data with typed production data; adapt absolute positioning to real layouts | M1 | `frontend/src/lib/site-data.ts (mock data to replace)` | 7/01 Colours; 7/02 Type | n/a (process) | none yet | todo |
| R1-26 | Extend missing admin, mobile and error screens in the same visual language | M1 | none | 5/ States folder (error states) | n/a (process) | none yet | todo |
| R1-27 | Preserve Hindi line breaks, matras and names under zoom | M2 | none | 7/02 Type; 2/01 Home (mobile) | all roles | none yet | todo |
| R1-28 | Do not flatten screens into images or copy a second framework into the repo | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-29 | Where a design is absent, document the gap and proceed with independent work | M1 | none | gap | n/a (process) | none yet | todo |
| R1-30 | Compare screenshots with supplied frames at original dimensions for representative phones, tablets and desktops; record material deviations | M5 | none | all frames | n/a (process) | none yet | todo |
| R1-31 | Never assume a feature works because its screen exists; a requirement is done only with recorded verification | M1 | none | n/a | n/a (process) | none yet | todo |
| R1-32 | Do not silently redesign any screen; deviations from the ZIP are documented | M1 | none | 1/01 Home; 3/01 Queue | n/a (process) | none yet | todo |
| R1-33 | Readers can watch embedded videos (embed allowlist applies) | M5 | none | 1/09 Gallery | Public | none yet | todo |

## R2. Section 2: product test

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R2-01 | AZT is a Hindi monthly for Delhi/NCR covering Jain, Agarwal, Vaishya and related communities, based in Janakpuri (context; drives copy and seed content) | M2 | none | 1/01 Home | n/a (context) | none yet | todo |
| R2-02 | The owner is a hands-on editor who can operate the whole flow alone from a phone | M2 | none | 2/01 Home; 4/01 Queue | ADMIN | none yet | todo |
| R2-03 | Staff get guided tasks (step-by-step next action) | M3 | none | 3/01 Queue; 4/02 Quick article | all staff roles | none yet | todo |
| R2-04 | Several advisers may suggest edits to the same content | M3 | none | 3/10 Revisions | Reviewer | none yet | todo |
| R2-05 | Only authorized humans can release content (no automated release) | M3 | none | 3/08 Schedule | Publisher | B:stories 'releases at the set time'; B:stories 'allows each command by role and refuses the rest'; B:policy 'presets' (website_job cannot publish); missing: nothing else; every release path is not enumerated | partial |
| R2-06 | Owner can upload a finished monthly PDF | M2 | none | 3/04 Upload 2 pages failed; States 19 Upload start | ADMIN | B:issues 'resumes, accepts a resent part...'; missing: admin or reader screen has no automated test | partial |
| R2-07 | Owner can verify the PDF cover and pages before release | M2 | none | 3/03 Media phone handoff; 6/08 Story Regions | ADMIN | B:issues 'can be previewed by staff page by page'; missing: admin or reader screen has no automated test | partial |
| R2-08 | Owner can choose issue dates for the PDF | M2 | none | 3/08 Schedule | ADMIN | B:issues 'refuses overlapping regular issues'; missing: admin or reader screen has no automated test | partial |
| R2-09 | Owner can preview the PDF issue before approval | M2 | none | 1/07 Paper reader; 2/07 Paper reader | ADMIN | B:issues 'can be previewed by staff page by page'; missing: admin or reader screen has no automated test | partial |
| R2-10 | Owner can approve and release a PDF issue without creating any articles | M2 | none | 3/10 Revisions | ADMIN | B:issues 'walks the states and refuses every illegal edge' (no articles exist); missing: admin or reader screen has no automated test | partial |
| R2-11 | Staff can manually create and edit web stories | M2 | none | 3/02 Quick article; 4/02 Quick article | Contributor; Desk editor | B:stories 'keeps the public copy unchanged until a correction is released'; missing: admin or reader screen has no automated test | partial |
| R2-12 | Staff can publish standalone stories (not tied to an issue) | M2 | none | 3/02 Quick article | Publisher | B:stories 'allows only the legal commands from <state>' (stories with no issue); missing: admin or reader screen has no automated test | partial |
| R2-13 | Staff can link a story to one or more pages of an issue | M3 | none | 3/07 Import link web story; 4/07 | Desk editor | B:stories 'links to printed pages only while that issue and file are live'; missing: admin or reader screen has no automated test | partial |
| R2-14 | One issue page can link to multiple stories | M3 | none | 3/07 Import link web story | Desk editor | none yet | todo |
| R2-15 | Provide a simple page picker for linking | M3 | none | 3/07 Import link web story | Desk editor | none yet | todo |
| R2-16 | Optional region selection when linking a story to a page | M3 | none | 3/07 Import link web story | Desk editor | B:stories 'links to printed pages only while that issue and file are live' (regions stored); missing: admin or reader screen has no automated test; link without a region not asserted | partial |
| R2-17 | Accessible linked-story list per page | M3 | none | 6/03 Story Item | Desk editor | none yet | todo |
| R2-18 | Reverse link from a story to its page(s) | M3 | none | 1/04 Article page 1 story; 1/03 Article two print pages | Public; Desk editor | B:stories 'links to printed pages only while that issue and file are live' (article returns its pages); missing: admin or reader screen has no automated test | partial |
| R2-19 | Page links map to the exact file version of the issue | M3 | `backend/prisma/schema.prisma (Article.pdfPageNumber`; `no file-version link yet)` | 3/07 Import link web story | Desk editor | B:stories 'links to printed pages only while that issue and file are live' | done |
| R2-20 | On PDF replacement, flag affected links for recheck before the new version is switched in | M3 | none | 3/09 Conflict | Publisher | B:stories 'checks permission, text and blockers again' (unverified link blocks release); missing: flagging links when a file is replaced is not tested | partial |
| R2-21 | Main workflow: upload one PDF or supported Quark export to start extraction | M4 | `backend/src/controllers/uploadController.ts`; `backend/src/routes/upload.ts` | 3/04 Upload 2 pages failed | Production operator | B:extraction 'starts one run per ready file'; W:jobs 'import_reads_every_page_and_assembles_once'; missing: Quark export input | partial |
| R2-22 | Select the edition for an uploaded source | M4 | `backend/src/controllers/editionsController.ts` | 3/05 Import ad beside news | Production operator | none yet | todo |
| R2-23 | Extract multiple independent articles from one issue | M4 | none | 3/06 Import two-page story | Production operator | W:layout 'two_columns_and_a_story_below_a_rule' | done |
| R2-24 | Verify article boundaries and names against their print sources | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: checking against the print source on screen | partial |
| R2-25 | Review photos attached to extracted articles | M4 | none | 3/03 Media phone handoff | Desk editor | none yet | todo |
| R2-26 | Approve a selected batch of extracted drafts | M4 | none | 3/08 Schedule | Desk editor + Publisher | B:extraction 'makes drafts once, from verified stories only, and publishes nothing'; missing: batch approval of the drafts | partial |
| R2-27 | Publish the PDF and web stories independently or together from the same review | M4 | none | 3/08 Schedule | Publisher | none yet | todo |
| R2-28 | Show extraction progress and exceptions in the CMS | M4 | none | 3/01 Queue; States 20 Upload running | Production operator | B:extraction 'shows a run and a page with their blocks and counts'; missing: admin or reader screen has no automated test | partial |
| R2-29 | Staff do not have to copy every article manually (extraction does the bulk) | M4 | none | 3/06 Import two-page story | all staff roles | none yet | todo |
| R2-30 | Manual article creation and PDF-only publication stay available when extraction is incomplete or providers are unavailable | M4 | none | 3/02 Quick article; States 21 Upload stopped | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:stories; missing: not tested with a failed extraction run | partial |
| R2-31 | Support interrupted uploads (resume without re-sending the whole file) | M2 | none | States 21 Upload stopped; 3/04 Upload 2 pages failed | Production operator | B:issues 'resumes, accepts a resent part and refuses wrong sizes and non-PDF bytes' | done |
| R2-32 | Validate uploaded files (type, size, signature) | M2 | `backend/src/middleware/upload.ts` | 3/04 Upload 2 pages failed | Production operator | B:issues 'resumes, ...refuses wrong sizes and non-PDF bytes'; 'refuses non-PDF names and bytes' | done |
| R2-33 | Detect duplicate uploads by issue and checksum | M2 | none | 3/09 Conflict | Production operator | B:issues 'refuses non-PDF names and bytes, and a second copy of the same file' | done |
| R2-34 | Index usable native text and approved OCR for search | M4 | none | n/a | system (search index) | B:search 'returns live stories, issues and pages'; W:jobs 'success_previews_come_before_text'; missing: approval of OCR text before indexing | partial |
| R2-35 | Provide manual keywords or transcripts for pages that cannot be resolved | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R2-36 | Clearly distinguish a page match from a published web article everywhere in the UI | M2 | none | 1/03 Article two print pages | all roles | B:search 'returns live stories, issues and pages' (type story or page); missing: admin or reader screen has no automated test | partial |
| R2-37 | The entire CMS stays functional with Sutradhaar offline (no hard dependency) | M5 | none | 5/ States folder | ADMIN | none yet | todo |
| R2-38 | The primary supported input is the final publication PDF | M2 | `backend/src/controllers/uploadController.ts` | 3/04 Upload 2 pages failed | Production operator | W:jobs 'import_reads_every_page_and_assembles_once' (PDF is the only input) | done |

## R3. Section 3: reader experience and editable information architecture

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R3-01 | Site name ऑल जोन टाइम्स and an editable description (seed: जैन, अग्रवाल एवं वैश्य समाज और जनकपुरी की खबरों का मासिक समाचार पत्र) | M2 | `frontend/src/app/layout.tsx`; `frontend/src/components/Header.tsx`; `frontend/src/components/Footer.tsx` | 1/01 Home; 6/01 Masthead | ADMIN | none yet | todo |
| R3-02 | Prominent top actions: “वर्तमान माह का समाचार पत्र पढ़ें” and “पुराने समाचार पत्र पढ़ें” | M2 | `frontend/src/app/page.tsx` | 1/01 Home; 2/01 Home | Public | none yet | todo |
| R3-03 | Resolve the current issue by configured issue dates | M2 | `backend/prisma/schema.prisma (Edition.startDate/endDate)` | 1/01 Home | Public | B:issues 'handles December to January and the 13th at midnight in India' | done |
| R3-04 | When the new issue is late, name the last available month explicitly | M2 | none | States 01 Home late issue | Public | B:issues 'handles December to January...' (latest and isLate); missing: admin or reader screen has no automated test | partial |
| R3-05 | With no issues, show a useful empty state | M2 | none | States 02 Home load failure (no empty frame) | Public | B:issues 'handles December to January...' (no current, no latest); missing: the empty state on screen | partial |
| R3-06 | Home shows the latest items | M2 | `frontend/src/app/page.tsx` | 1/01 Home | Public | none yet | todo |
| R3-07 | Home shows editor selections | M5 | none | 1/01 Home | Public | none yet | todo |
| R3-08 | Home shows community and locality feeds | M5 | none | 1/02 Topic group | Public | none yet | todo |
| R3-09 | Home shows upcoming events | M5 | none | 1/01 Home | Public | none yet | todo |
| R3-10 | Home shows videos | M5 | none | 1/09 Gallery | Public | none yet | todo |
| R3-11 | Home shows an archive section | M2 | `frontend/src/app/archive/page.tsx` | 1/06 Archive | Public | none yet | todo |
| R3-12 | Home shows a short editable introduction | M5 | none | 1/01 Home | Admin (Pages) | none yet | todo |
| R3-13 | Home shows achievements | M5 | none | 1/11 Achievements | Public | none yet | todo |
| R3-14 | Home shows submissions call-to-action | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-15 | Home shows advertising | M5 | none | 1/15 Advertise | Public | none yet | todo |
| R3-16 | Editors can reorder Home sections | M5 | none | 3/01 Queue (no Home frame) | Admin (Pages) | none yet | todo |
| R3-17 | Editors can pin Home sections | M5 | none | gap | Admin (Pages) | none yet | todo |
| R3-18 | Editors can expire Home sections on a set date | M5 | none | gap | Admin (Pages) | none yet | todo |
| R3-19 | Editors can preview Home sections before publishing | M5 | none | gap | Admin (Pages) | none yet | todo |
| R3-20 | Editors can hide Home sections | M5 | none | gap | Admin (Pages) | none yet | todo |
| R3-21 | Set fallback rules when a section has no content | M5 | none | gap | Admin (Pages) | none yet | todo |
| R3-22 | Remove duplicate items across Home sections | M5 | none | gap | Admin (Pages) | F:sections 'a section keeps tagged stories even when all are already shown' and 'unshown stories come first'; missing: DEVIATES: duplicates are only pushed down, and repeat rather than leave a section empty | partial |
| R3-23 | No invented breaking news, inflated counters or stale placeholder data on any page | M2 | `frontend/src/lib/site-data.ts (static data to audit)` | n/a | all roles | none yet | todo |
| R3-24 | Keep every original menu destination reachable through compact groups, landing pages and an accessible full menu | M2 | `frontend/src/components/Header.tsx` | 1/01 Home | Public | none yet | todo |
| R3-25 | Seed editable Hindi labels for all menu items | M2 | `frontend/src/components/Header.tsx (hard-coded labels)` | 1/01 Home | Admin (Pages) | none yet | todo |
| R3-26 | Menu destination: होम | M2 | `frontend/src/app/page.tsx` | 1/01 Home | Public | none yet | todo |
| R3-27 | Menu destination: ताजा खबरें | M2 | `frontend/src/app/articles/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-28 | Menu destination: मासिक समाचार पत्र | M2 | `frontend/src/app/newspapers/page.tsx` | 1/06 Archive | Public | none yet | todo |
| R3-29 | Menu destination: जैन समाज | M5 | `frontend/src/app/communities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-30 | Menu destination: अग्रवाल समाज | M5 | `frontend/src/app/communities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-31 | Menu destination: वैश्य समाज | M5 | `frontend/src/app/communities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-32 | Menu destination: खंडेलवाल समाज | M5 | `frontend/src/app/communities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-33 | Menu destination: अन्य समाज | M5 | `frontend/src/app/communities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-34 | Menu destination: जनकपुरी | M5 | `frontend/src/app/localities/page.tsx` | 1/02 Topic group | Public | none yet | todo |
| R3-35 | Menu destination: जैन क्रांतिकारी (configurable collection; label pending editorial clarification) | M5 | none | 1/08 Krantikari | Admin (Pages) | none yet | todo |
| R3-36 | Menu destination: अग्रवाल क्रांतिकारी (configurable collection; label pending editorial clarification) | M5 | none | 1/08 Krantikari | Admin (Pages) | none yet | todo |
| R3-37 | Menu destination: बच्चों के लिए खेल प्रतियोगिता | M5 | none | gap | Public | none yet | todo |
| R3-38 | Menu destination: पर्व एवं त्योहार | M5 | `frontend/src/app/categories/page.tsx` | gap | Public | none yet | todo |
| R3-39 | Menu destination: लेख एवं विचार | M5 | `frontend/src/app/categories/page.tsx` | gap | Public | none yet | todo |
| R3-40 | Menu destination: राशिफल | M5 | `frontend/src/app/categories/page.tsx` | gap | Public | none yet | todo |
| R3-41 | Menu destination: वास्तुशास्त्र | M5 | `frontend/src/app/categories/page.tsx` | gap | Public | none yet | todo |
| R3-42 | Menu destination: स्वाद की दुनिया (रेसिपी) | M5 | `frontend/src/app/categories/page.tsx` | gap | Public | none yet | todo |
| R3-43 | Menu destination: दिल्ली पुलिस की खबरें | M5 | none | gap | Public | none yet | todo |
| R3-44 | Menu destination: फोटो गैलरी | M5 | none | 1/09 Gallery | Public | none yet | todo |
| R3-45 | Menu destination: वीडियो गैलरी | M5 | none | 1/09 Gallery | Public | none yet | todo |
| R3-46 | Menu destination: हमारी उपलब्धियां | M5 | none | 1/11 Achievements | Public | none yet | todo |
| R3-47 | Menu destination: हमारे बारे में | M5 | `frontend/src/app/about/page.tsx` | 1/12 Team | Public | none yet | todo |
| R3-48 | Menu destination: संपर्क करें | M5 | none | 1/16 Contact | Public | none yet | todo |
| R3-49 | Menu destination: समाचार भेजें | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-50 | Menu destination: विज्ञापन दें | M5 | none | 1/15 Advertise | Public | none yet | todo |
| R3-51 | Gallery collection: निर्देशिका भेंट | M5 | none | 1/10 Directory | Admin (Media) | none yet | todo |
| R3-52 | Gallery collection: समाचार पत्र भेंट | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-53 | Gallery collection: राजनेता | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-54 | Gallery collection: दिल्ली पुलिस | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-55 | Gallery collection: धर्मगुरु | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-56 | Gallery collection: बॉलीवुड | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-57 | Distinguish photo collections from news subjects | M5 | none | 1/09 Gallery | Admin (Media) | none yet | todo |
| R3-58 | Distinguish downloadable directory editions from opt-in directory listings | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R3-59 | Support Delhi zones, localities and NCR towns as places | M5 | none | 1/02 Topic group | Admin (Places) | none yet | todo |
| R3-60 | Janakpuri is readily reachable in one tap from every place filter | M5 | none | 1/02 Topic group | Public | none yet | todo |
| R3-61 | A story can belong to several communities | M5 | `backend/prisma/schema.prisma (ArticleCommunity)` | 1/02 Topic group | Desk editor | none yet | todo |
| R3-62 | A story can involve several people | M5 | none | gap | Desk editor | none yet | todo |
| R3-63 | A story can involve several organisations | M5 | none | gap | Desk editor | none yet | todo |
| R3-64 | A story can carry several topics | M5 | `backend/prisma/schema.prisma (ArticleCategory)` | 1/02 Topic group | Desk editor | none yet | todo |
| R3-65 | A story can carry several locations | M5 | `backend/prisma/schema.prisma (ArticleRegion)` | 1/02 Topic group | Desk editor | none yet | todo |
| R3-66 | Never infer someone's religion or community from a name | M2 | none | n/a | all roles | none yet | todo |
| R3-67 | Achievements has an editable timeline | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-68 | Achievements shows founding and milestones | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-69 | Achievements lists the Rashtrapati Bhavan directory launch (only if documented) | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-70 | Achievements lists the Atal Bihari Vajpayee directory launch (only if documented) | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-71 | Achievements shows historical photos | M5 | none | 1/11 Achievements | Admin (Media) | none yet | todo |
| R3-72 | Achievements shows YouTube milestones | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-73 | Achievements includes the जनता की अदालत entry | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R3-74 | Dated roles for patrons, advisers, managing editor, editor and correspondents | M5 | none | 1/12 Team | Admin (Pages) | none yet | todo |
| R3-75 | Require evidence and editorial confirmation before any historical claim is published | M5 | none | 1/11 Achievements | Publisher | none yet | todo |
| R3-76 | Include publication details | M5 | none | 1/12 Team | Admin (Pages) | none yet | todo |
| R3-77 | Include a correction policy page | M5 | none | 1/14 Correction | Admin (Pages) | none yet | todo |
| R3-78 | Include a privacy statement | M5 | none | 1/16 Contact | Admin (Pages) | none yet | todo |
| R3-79 | Include contact details | M5 | none | 1/16 Contact | Admin (Pages) | none yet | todo |
| R3-80 | Include verified social links only | M5 | none | 1/16 Contact | Admin (Sharing) | none yet | todo |
| R3-81 | Article page has a stable URL | M2 | `frontend/src/app/articles/[slug]/page.tsx`; `backend/src/controllers/articlesController.ts` | 1/04 Article page 1 story | Public | B:stories 'strips scripts...keeps Hindi slugs distinct' (slug never moves); missing: admin or reader screen has no automated test | partial |
| R3-82 | Article page shows the headline | M2 | `frontend/src/app/articles/[slug]/page.tsx` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-83 | Article page shows the summary | M2 | `frontend/src/app/articles/[slug]/page.tsx (excerpt)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-84 | Article page shows the byline | M2 | `backend/prisma/schema.prisma (Article.author)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-85 | Article page shows the publication date | M2 | `backend/prisma/schema.prisma (Article.createdAt)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-86 | Article page shows the updated time | M2 | `backend/prisma/schema.prisma (Article.updatedAt)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-87 | Article page shows the locality | M2 | `backend/prisma/schema.prisma (ArticleRegion)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-88 | Article body is structured Hindi text | M2 | `backend/prisma/schema.prisma (Article.content as text)` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-89 | Optional English summary on the article | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-90 | Accessible media on the article | M2 | `frontend/src/app/articles/[slug]/page.tsx` | 1/04 Article page 1 story | Public | none yet | todo |
| R3-91 | Media captions | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-92 | Media credits | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-93 | Related items below the article | M5 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-94 | Print source links on the article (page of an issue) | M2 | none | 1/03 Article two print pages | Public | B:stories 'links to printed pages only while that issue and file are live'; missing: admin or reader screen has no automated test | partial |
| R3-95 | Corrections are shown on the article | M2 | none | 1/14 Correction | Public | B:stories 'keeps the public copy unchanged until a correction is released' (correctionNote returned); missing: admin or reader screen has no automated test | partial |
| R3-96 | Report-error action on the article | M2 | none | 1/14 Correction | Public | none yet | todo |
| R3-97 | Copy-link action on the article | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-98 | Native share action on the article | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R3-99 | WhatsApp share action below every story | M2 | none | 1/04 Article page 1 story; 2/04 Article page 1 story | Public | none yet | todo |
| R3-100 | Deep links keep working across slug changes (redirect from old slug) | M2 | `backend/src/controllers/articlesController.ts (slug is unique`; `no redirect table)` | n/a | Public | B:stories 'strips scripts...' and B:slug (slug does not change on edit); missing: redirect from an old slug | partial |
| R3-101 | Font sizing control on article pages | M2 | none | 6/05 Text Sizer | Public | none yet | todo |
| R3-102 | Remember the reading position locally on the device | M2 | none | 6/05 Text Sizer | Public | none yet | todo |
| R3-103 | Archive filter by month | M2 | `frontend/src/app/archive/page.tsx` | 1/06 Archive | Public | none yet | todo |
| R3-104 | Archive filter by year | M2 | `frontend/src/app/archive/page.tsx` | 1/06 Archive | Public | none yet | todo |
| R3-105 | Archive filter by date range | M2 | none | 1/06 Archive | Public | none yet | todo |
| R3-106 | Archive filter by edition type | M2 | none | 1/06 Archive | Public | none yet | todo |
| R3-107 | Archive cover grid view | M2 | `frontend/src/components/EditionCard.tsx` | 1/06 Archive; 6/04 Issue Cover | Public | none yet | todo |
| R3-108 | Archive cover list view | M2 | none | 1/06 Archive | Public | none yet | todo |
| R3-109 | Older issues are reachable from the archive | M2 | `frontend/src/app/newspapers/page.tsx` | 5/06 Archive full; 5/07 Archive empty | Public | none yet | todo |
| R3-110 | Viewer shows page thumbnails | M2 | none | 6/09 Page Thumbnails | Public | none yet | todo |
| R3-111 | Viewer supports page entry (type a page number) | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-112 | Viewer supports next and previous page | M2 | `frontend/src/app/digital-paper/[slug]/PDFViewerInner.tsx` | 1/07 Paper reader | Public | none yet | todo |
| R3-113 | Viewer supports keyboard navigation | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-114 | Viewer supports pinch-zoom | M2 | `frontend/src/app/digital-paper/[slug]/PDFViewerInner.tsx (verify)` | 1/07 Paper reader | Public | none yet | todo |
| R3-115 | Viewer supports fit-width | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-116 | Viewer supports swipe between pages | M2 | none | 2/07 Paper reader | Public | none yet | todo |
| R3-117 | Optional desktop two-page spreads | M5 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-118 | Optional page-turn animation on desktop, disabled under reduced motion | M5 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-119 | Viewer supports rotating a page where needed | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-120 | Viewer supports fullscreen | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-121 | Viewer supports in-issue text search | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-122 | Viewer supports a deep link to a page | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-123 | Viewer lets readers download the approved PDF only | M2 | `frontend/src/app/digital-paper/[slug]/EpaperViewerClient.tsx (verify)` | 1/07 Paper reader | Public | B:issues 'shows nothing of an unreleased or withdrawn issue on any route'; missing: the viewer's download control | partial |
| R3-124 | Viewer lets readers share a page or the issue | M2 | none | 1/07 Paper reader | Public | none yet | todo |
| R3-125 | Tapping a story region shows reflowed text and returns to the same zoom and page | M3 | none | 6/08 Story Regions; 1/03 Article two print pages | Public | none yet | todo |
| R3-126 | Lazy-load pages near the current page | M2 | none | 5/09 Paper loading | Public | none yet | todo |
| R3-127 | Offer an accessible HTML fallback for an issue | M2 | none | 5/10 Paper load failure | Public | none yet | todo |
| R3-128 | Offer a low-bandwidth fallback for an issue | M2 | none | 5/10 Paper load failure | Public | none yet | todo |
| R3-129 | Print page labels can differ from PDF page indexes | M2 | `backend/prisma/schema.prisma (Article.pdfPageNumber only`; `no label field)` | 1/07 Paper reader | Desk editor | none yet | todo |
| R3-130 | Search covers published stories | M2 | `frontend/src/app/articles/ArticlesClient.tsx`; `frontend/src/lib/fuzzySearch.ts (client-side only)` | 1/05 Search | Public | B:search 'returns live stories, issues and pages, and nothing held back' | done |
| R3-131 | Search covers permitted page text | M2 | none | 1/05 Search | Public | B:search 'returns live stories, issues and pages, and nothing held back' | done |
| R3-132 | Search covers people | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-133 | Search covers organisations | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-134 | Search covers events | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-135 | Search covers directories | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-136 | Search covers issues | M2 | none | 1/05 Search | Public | B:search 'returns live stories, issues and pages, and nothing held back' | done |
| R3-137 | Search indexes Hindi Unicode text | M2 | none | 1/05 Search | Public | B:search 'finds a name in any of its spellings and marks it' | done |
| R3-138 | Search indexes Latin names | M2 | none | 1/05 Search | Public | B:search 'finds a name in any of its spellings and marks it' | done |
| R3-139 | Search indexes Hinglish aliases | M2 | none | 1/05 Search | Public | B:search 'finds a name in any of its spellings' (Agarwal); missing: aliases beyond the one tested name | partial |
| R3-140 | Search matches spelling variants such as अग्रवाल / Agarwal / Aggarwal | M2 | `frontend/src/lib/fuzzySearch.ts (verify coverage)` | 1/05 Search | Public | B:search 'finds a name in any of its spellings and marks it' | done |
| R3-141 | Search preserves display text while matching normalized forms | M2 | none | 1/05 Search | Public | B:search 'finds a name in any of its spellings and marks it' | done |
| R3-142 | Search ranks exact names and headings before fuzzy matches | M2 | `frontend/src/lib/fuzzySearch.ts (verify ranking)` | 1/05 Search | Public | B:search 'finds a name...' (title before body); missing: exact-before-fuzzy ranking | partial |
| R3-143 | Search offers suggestions | M2 | none | 5/04 Search nothing found | Public | none yet | todo |
| R3-144 | Search shows snippets | M2 | none | 1/05 Search | Public | B:search 'finds a name...' (snippet and ranges); F:workflow 'snippet ranges become text segments, never markup'; missing: admin or reader screen has no automated test | partial |
| R3-145 | Search highlights matches in source pages | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-146 | Search sorts by relevance or latest | M2 | none | 1/05 Search | Public | B:search 'filters by date and tag, sorts and pages' | done |
| R3-147 | Search filters are kept in a shareable URL | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-148 | Search filter by month and year | M2 | none | 1/05 Search | Public | B:search 'filters by date and tag' (from/to); missing: month and year controls | partial |
| R3-149 | Search filter by person | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-150 | Search filter by organisation | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-151 | Search filter by region | M2 | none | 1/05 Search | Public | B:search 'filters by date and tag, sorts and pages' | done |
| R3-152 | Search filter by community | M2 | none | 1/05 Search | Public | none yet | todo |
| R3-153 | Search filter by type | M2 | none | 1/05 Search | Public | B:search 'returns live stories...' (type=story); missing: other types | partial |
| R3-154 | Search uses measured Postgres indexes (measure before adding more) | M2 | none | n/a | system | none yet | todo |
| R3-155 | Search tests cover common Hindi terms and mixed-script queries | M2 | none | n/a | system | B:search 'finds a name in any of its spellings and marks it' | done |
| R3-156 | Search excludes private metadata | M2 | none | n/a | system | none yet | todo |
| R3-157 | Search excludes drafts and withdrawn material | M2 | none | n/a | system | B:search 'returns live stories...' and 'is live at once after publishing and empty at once after withdrawal' | done |
| R3-158 | Search excludes sensitive unapproved page text | M2 | none | n/a | system | B:search 'returns live stories...' (unreleased pages excluded); missing: per-page sensitivity approval | partial |
| R3-159 | Events show date | M5 | none | 1/01 Home (events block) | Admin (Events) | none yet | todo |
| R3-160 | Events show venue | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-161 | Events show organiser | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-162 | Events show directions | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-163 | Events support calendar export | M5 | none | gap | Public | none yet | todo |
| R3-164 | Events show a registration deadline | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-165 | Events support cancellation | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-166 | Events record results | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-167 | Competitions have age bands | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-168 | Competitions have published rules | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-169 | Competitions have a capacity limit | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-170 | Competitions accept guardian submission for minors | M5 | none | gap | Public | none yet | todo |
| R3-171 | Competitions issue a private registration reference | M5 | none | gap | Public | none yet | todo |
| R3-172 | Competitions have a review step for entries | M5 | none | gap | Desk editor | none yet | todo |
| R3-173 | Competitions have a waitlist | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-174 | Competitions publish results | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-175 | Competition public gallery requires separate consent | M5 | none | gap | Admin (Events) | none yet | todo |
| R3-176 | Public intake: news submission with confirmation, reference, abuse controls and private follow-up | M5 | none | 1/13 Submit news; 5/13 Submit errors; 5/14 Submit sent | Public | none yet | todo |
| R3-177 | Public intake: voice note submission | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-178 | Public intake: photo submission | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-179 | Public intake: event submission | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-180 | Public intake: correction submission | M5 | none | 1/14 Correction | Public | none yet | todo |
| R3-181 | Public intake: listing update submission | M5 | none | 1/10 Directory | Public | none yet | todo |
| R3-182 | Public intake: contact enquiry | M5 | none | 1/16 Contact | Public | none yet | todo |
| R3-183 | Public intake: advertising enquiry | M5 | none | 1/15 Advertise | Public | none yet | todo |
| R3-184 | Public intake submits without requiring a WhatsApp integration | M5 | none | 1/13 Submit news | Public | none yet | todo |
| R3-185 | Second archive CTA “पुराने समाचार पत्र पढ़ें” is shown prominently at the top (separate from the current-issue CTA) | M2 | `frontend/src/app/page.tsx (verify)` | 1/01 Home; 2/01 Home | Public | none yet | todo |
| R3-186 | After tapping a story region, return to the same zoom and page | M3 | none | 1/03 Article two print pages | Public | none yet | todo |
| R3-187 | Public intake: every submission shows a confirmation to the submitter | M5 | none | 5/14 Submit sent | Public | none yet | todo |
| R3-188 | Public intake: every submission gets a reference the submitter can quote | M5 | none | 5/14 Submit sent | Public | none yet | todo |
| R3-189 | Public intake: abuse controls (rate limits, spam checks) on every form | M5 | none | 5/13 Submit errors | Public | none yet | todo |
| R3-190 | Public intake: private follow-up with the submitter, never through public pages | M5 | none | 3/09 Conflict | Desk editor | none yet | todo |

## R4. Section 4: administrative capabilities (generic controls and module rows)

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R4-01 | Ordinary managed objects have create | M3 | none | n/a | ADMIN; Desk editor | none yet | todo |
| R4-02 | Ordinary managed objects have list | M3 | `frontend/src/app/admin/articles/page.tsx`; `frontend/src/app/admin/editions/page.tsx`; `frontend/src/app/admin/directory/page.tsx`; `frontend/src/app/admin/users/page.tsx` | n/a | ADMIN | none yet | todo |
| R4-03 | Ordinary managed objects have detail view | M3 | none | n/a | ADMIN | none yet | todo |
| R4-04 | Ordinary managed objects have search | M3 | none | n/a | ADMIN | Story queue searches in SQL; B:story-desk 'filters the queue on the server and saves filters per user'; other objects pending | partial |
| R4-05 | Ordinary managed objects have filter | M3 | none | n/a | ADMIN | Story queue filters in SQL and keeps filters in the URL; B:story-desk 'filters the queue on the server and saves filters per user'; other objects pending | partial |
| R4-06 | Ordinary managed objects have sort | M3 | none | n/a | ADMIN | Story queue supports update date, creation date and title sorts; other objects pending | partial |
| R4-07 | Ordinary managed objects have pagination | M3 | none | n/a | ADMIN | Story queue uses 30-row pages or a cursor; B:story-desk 'filters the queue on the server and saves filters per user'; other objects pending | partial |
| R4-08 | Ordinary managed objects have update with version check | M3 | `backend/src/controllers/articlesController.ts (no version check)` | n/a | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:issues 'answers 409 to a stale version'; B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: other managed objects | partial |
| R4-09 | Ordinary managed objects have soft-delete | M3 | `backend/prisma/schema.prisma (hard delete via onDelete)` | n/a | ADMIN | Stories move to the bin; B:story-desk 'keeps duplicate and restored revisions private'; other objects pending | partial |
| R4-10 | Ordinary managed objects have restore after soft-delete | M3 | none | n/a | ADMIN | Stories restore from the bin; B:story-desk 'keeps duplicate and restored revisions private'; other objects pending | partial |
| R4-11 | Preview where meaningful | M3 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R4-12 | Bulk selection where meaningful | M3 | none | 3/01 Queue | Desk editor | Story queue supports bulk assignment, tagging and submission; B:story-desk 'returns a result for each bulk action'; other objects pending | partial |
| R4-13 | Version history where meaningful | M3 | none | 3/10 Revisions | Desk editor | B:stories 'keeps the public copy unchanged...' (revisions); missing: other objects | partial |
| R4-14 | Diff between versions where meaningful | M3 | none | 3/10 Revisions | Desk editor | Story history compares any two revisions field by field; browser test pending | partial |
| R4-15 | Rollback to a prior version where meaningful | M3 | none | 3/10 Revisions | Desk editor | B:stories '...restore-revision'; B:issues 'can be rolled back by uploading the earlier file again'; missing: other objects | partial |
| R4-16 | Restricted lifecycles use domain actions, not generic updates | M3 | none | n/a | policy | B:bugs 'refuses fields outside the whitelist and bad types'; B:stories 'allows only the legal commands from <state>' | done |
| R4-17 | Never expose arbitrary table writes | M3 | `backend/src/routes/ (generic PUT by id per module)` | n/a | policy | B:bugs 'refuses fields outside the whitelist and bad types'; missing: other write routes | partial |
| R4-18 | Show references and impact before deletion | M3 | none | 3/09 Conflict | ADMIN | Story removal shows revision, annotation, assignment, page and dependency counts; B:story-desk 'keeps duplicate and restored revisions private'; other objects pending | partial |
| R4-19 | Safe reassignment of records | M3 | none | 3/10 Revisions | ADMIN | People transfers story and edition assignments; B:story-desk 'transfers open work together'; other objects pending | partial |
| R4-20 | Merge records (people, places, taxonomies, inbox items) | M5 | none | gap | ADMIN | none yet | todo |
| R4-21 | Redirects are created on merge and slug change | M5 | none | gap | ADMIN | none yet | todo |
| R4-22 | Prevent orphaning of records (block deletes that leave dangling references) | M3 | `backend/prisma/schema.prisma (SetNull on Article.edition)` | n/a | policy | none yet | todo |
| R4-23 | Permanent purge requires a retention period check | M6 | none | 5/12 Recovery | ADMIN | Story purge checks 30 days in the bin; B:story-desk purge checks; other objects pending | partial |
| R4-24 | Permanent purge requires dependency checks | M6 | none | 5/12 Recovery | ADMIN | Story purge checks candidate, submission and event references; other objects pending | partial |
| R4-25 | Permanent purge requires recent authentication | M6 | none | 5/12 Recovery | ADMIN | Story purge requires recent sign-in; B:story-desk purge checks; other objects pending | partial |
| R4-26 | Permanent purge requires typed confirmation | M6 | none | 5/12 Recovery | ADMIN | Story purge requires typing the slug; B:story-desk purge checks; other objects pending | partial |
| R4-27 | Permanent purge writes an audit event | M6 | none | 5/12 Recovery | ADMIN | Story purge writes an audit event; B:story-desk purge checks; other objects pending | partial |
| R4-28 | Dashboard: my tasks | M5 | none | 3/01 Queue | all staff roles | none yet | todo |
| R4-29 | Dashboard: approvals waiting | M5 | none | 3/01 Queue | Publisher | none yet | todo |
| R4-30 | Dashboard: issues due | M5 | none | 3/01 Queue | Publisher | none yet | todo |
| R4-31 | Dashboard: unresolved names | M5 | none | 3/01 Queue | Desk editor | none yet | todo |
| R4-32 | Dashboard: failed jobs | M5 | none | 3/01 Queue | ADMIN | none yet | todo |
| R4-33 | Dashboard: expiring campaigns | M5 | none | gap | Sales | none yet | todo |
| R4-34 | Dashboard: calendar | M5 | none | gap | all staff roles | none yet | todo |
| R4-35 | Dashboard: keyboard shortcuts | M5 | none | gap | all staff roles | none yet | todo |
| R4-36 | Dashboard: saved filters | M5 | none | gap | all staff roles | Per-user saved filters in the story queue; B:story-desk 'filters the queue on the server and saves filters per user'; dashboard placement pending | partial |
| R4-37 | Dashboard: workload by assignee | M5 | none | gap | Desk editor | none yet | todo |
| R4-38 | Dashboard: owner view of all activity | M5 | none | gap | ADMIN | none yet | todo |
| R4-39 | Editions: create an issue period and type | M4 | `backend/src/controllers/editionsController.ts`; `backend/prisma/schema.prisma (Edition)` | 3/08 Schedule | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-40 | Editions: set cover | M4 | `backend/prisma/schema.prisma (Edition.coverImage)` | 6/04 Issue Cover | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-41 | Editions: upload a version | M2 | `backend/src/controllers/uploadController.ts` | 3/04 Upload 2 pages failed | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-42 | Editions: replace a version | M2 | none | 3/09 Conflict | ADMIN | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-43 | Editions: reorder logical presentation | M4 | none | gap | ADMIN | none yet | todo |
| R4-44 | Editions: inspect pages | M4 | none | 3/03 Media phone handoff | Production operator | B:issues 'can be previewed by staff page by page'; missing: admin or reader screen has no automated test | partial |
| R4-45 | Editions: relink page links to a new version | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R4-46 | Editions: compare two versions | M4 | none | 3/10 Revisions | Production operator | none yet | todo |
| R4-47 | Editions: validate a version | M2 | none | 3/04 Upload 2 pages failed | Production operator | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-48 | Editions: approve | M3 | none | 3/08 Schedule | Publisher | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-49 | Editions: schedule release | M3 | none | 3/08 Schedule; 5/22 Schedule set | Publisher | none yet | todo |
| R4-50 | Editions: release | M2 | none | 3/08 Schedule | Publisher | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-51 | Editions: withdraw | M2 | none | 3/09 Conflict | Publisher | B:issues 'walks the states and refuses every illegal edge'; B:issues 'voids approval...' / 'a replacement file on a live issue'; missing: admin or reader screen has no automated test | partial |
| R4-52 | Editions: restore a withdrawn issue | M2 | none | 5/12 Recovery | Publisher | B:issues 'walks the states and refuses every illegal edge' (withdraw, approve again, release); missing: admin or reader screen has no automated test | partial |
| R4-53 | Editions: export | M2 | none | n/a | Analyst; ADMIN | none yet | todo |
| R4-54 | Editions: keep original bytes immutable | M2 | none | n/a | system | B:issues 'resumes...' (no part accepted after completion) and 'can be rolled back...' (new file each time) | done |
| R4-55 | Imports: inspect source bundles | M4 | none | 3/06 Import two-page story | Production operator | none yet | todo |
| R4-56 | Imports: start a run | M4 | none | 3/04 Upload 2 pages failed | Production operator | B:extraction 'starts one run per ready file' / 'cancels an open run'; missing: admin or reader screen has no automated test | partial |
| R4-57 | Imports: pause a run | M4 | none | 5/21 Upload stopped | Production operator | none yet | todo |
| R4-58 | Imports: resume a run | M4 | none | 5/20 Upload running | Production operator | none yet | todo |
| R4-59 | Imports: cancel a run | M4 | none | 5/21 Upload stopped | Production operator | B:extraction 'starts one run per ready file' / 'cancels an open run'; missing: admin or reader screen has no automated test | partial |
| R4-60 | Imports: retry a page | M4 | none | 3/04 Upload 2 pages failed | Production operator | B:extraction 'retries only the failed pages'; missing: admin or reader screen has no automated test | partial |
| R4-61 | Imports: retry a stage | M4 | none | 3/04 Upload 2 pages failed | Production operator | B:extraction 'closes pages and runs whose jobs died'; missing: choosing a stage to retry | partial |
| R4-62 | Imports: rerun regions | M4 | none | 3/06 Import two-page story | Production operator | none yet | todo |
| R4-63 | Imports: select an extraction profile | M4 | none | 3/05 Import ad beside news | Production operator | none yet | todo |
| R4-64 | Imports: compare runs | M4 | none | 3/10 Revisions | Production operator | none yet | todo |
| R4-65 | Imports: review exclusions | M4 | none | 3/05 Import ad beside news | Desk editor | B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: admin or reader screen has no automated test | partial |
| R4-66 | Proof desk: split a region | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'splits and merges, keeping the originals' (by text blocks); missing: drawing page regions and the screen | partial |
| R4-67 | Proof desk: join regions | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'splits and merges, keeping the originals' (by text blocks); missing: drawing page regions and the screen | partial |
| R4-68 | Proof desk: reorder blocks | M4 | none | 3/06 Import two-page story | Desk editor | F:desk 'reordering sends the new order of every block'; missing: server side of reorder | partial |
| R4-69 | Proof desk: relink continuation | M4 | none | 3/07 Import link web story | Desk editor | none yet | todo |
| R4-70 | Reconcile duplicates | M4 | none | 3/09 Conflict | Desk editor | Extraction links exact matches by edition, page and fingerprint; B:extraction 'links a second extraction of the same story'; other reconciliation flows pending | partial |
| R4-71 | Accept selected drafts | M4 | none | 3/08 Schedule | Desk editor | B:extraction 'makes drafts once, from verified stories only, and publishes nothing'; missing: admin or reader screen has no automated test | partial |
| R4-72 | Undo an unused import | M4 | none | 3/12 Recovery | Production operator | none yet | todo |
| R4-73 | Articles: write a standalone story | M3 | `frontend/src/app/admin/articles/new/page.tsx` | 3/02 Quick article | Contributor; Desk editor | B:stories 'allows only the legal commands from <state>'; missing: admin or reader screen has no automated test | partial |
| R4-74 | Articles: write a story linked to an issue page | M3 | none | 3/07 Import link web story | Desk editor | B:stories 'links to printed pages only...'; missing: admin or reader screen has no automated test | partial |
| R4-75 | Articles: structured blocks | M3 | none | 3/02 Quick article | Contributor | none yet | todo |
| R4-76 | Articles: paste cleanup | M3 | none | 3/02 Quick article | Contributor | F:sanitize 'plain text becomes paragraphs' and 'removes script...'; missing: paste behaviour in the editor | partial |
| R4-77 | Articles: autosave | M3 | none | 3/02 Quick article | Contributor | none yet | todo |
| R4-78 | Articles: preview | M3 | none | 3/02 Quick article | Contributor | none yet | todo |
| R4-79 | Articles: duplicate a story | M3 | none | 3/01 Queue | Desk editor | B:story-desk 'keeps duplicate and restored revisions private'; browser test pending | partial |
| R4-80 | Articles: assign a story | M3 | none | 3/01 Queue | Desk editor | B:story-desk 'enforces story and issue assignments' and 'transfers open work together'; browser test pending | partial |
| R4-81 | Articles: suggest edits | M3 | none | 3/10 Revisions | Reviewer | B:story-desk 'applies suggestions through versioned draft saves and explains approval blockers'; browser test pending | partial |
| R4-82 | Articles: compare revisions | M3 | none | 3/10 Revisions | Desk editor | Story history compares any two revisions field by field; browser test pending | partial |
| R4-83 | Articles: tag | M3 | none | 3/02 Quick article | Desk editor | B:bugs 'updates allowed fields, replaces tags...'; missing: admin or reader screen has no automated test | partial |
| R4-84 | Articles: attach media | M3 | none | 3/03 Media phone handoff | Desk editor | B:stories 'shows nothing of a draft or withdrawn story' (featured image); missing: other media | partial |
| R4-85 | Articles: reorder sections | M3 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R4-86 | Articles: highlight | M3 | `backend/prisma/schema.prisma (Article.isHighlighted)` | 3/01 Queue | Desk editor | none yet | todo |
| R4-87 | Articles: set score | M3 | `backend/prisma/schema.prisma (Article.score)` | 3/01 Queue | Desk editor | none yet | todo |
| R4-88 | Articles: set expiry | M3 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R4-89 | Articles: schedule | M3 | none | 3/08 Schedule | Publisher | B:stories 'releases at the set time and not before, unless unscheduled'; missing: admin or reader screen has no automated test | partial |
| R4-90 | Articles: correct a published story | M3 | none | 3/09 Conflict | Publisher | B:stories 'keeps the public copy unchanged until a correction is released'; missing: admin or reader screen has no automated test | partial |
| R4-91 | Articles: retract a published story | M3 | none | 3/09 Conflict | Publisher | B:stories 'allows each command by role and refuses the rest' (withdraw); missing: retraction as distinct from withdrawal; screen | partial |
| R4-92 | Articles: redirect a story | M3 | none | gap | Publisher | B:story-desk 'publishes captions with the approved revision, redirects old slugs and returns 410 after withdrawal'; frontend response helper covered | partial |
| R4-93 | People: aliases | M5 | none | gap | Desk editor | none yet | todo |
| R4-94 | People: translations | M5 | none | gap | Desk editor | none yet | todo |
| R4-95 | People and places: hierarchy without cycles | M5 | none | gap | ADMIN | none yet | todo |
| R4-96 | People: public biography | M5 | none | gap | Desk editor | none yet | todo |
| R4-97 | People: affiliations with dates | M5 | none | gap | Desk editor | none yet | todo |
| R4-98 | People: evidence attached to affiliations | M5 | none | gap | Desk editor | none yet | todo |
| R4-99 | People and organisations: merge | M5 | none | gap | ADMIN | none yet | todo |
| R4-100 | People and organisations: split | M5 | none | gap | ADMIN | none yet | todo |
| R4-101 | Taxonomies: usage counts | M5 | none | gap | Desk editor | none yet | todo |
| R4-102 | Taxonomies: untag | M5 | none | gap | Desk editor | none yet | todo |
| R4-103 | Taxonomies: hide | M5 | none | gap | Desk editor | none yet | todo |
| R4-104 | Taxonomies: reorder | M5 | none | gap | Desk editor | none yet | todo |
| R4-105 | Scoped exports for people, organisations, places and taxonomies | M5 | none | gap | Analyst; ADMIN | none yet | todo |
| R4-106 | Media: upload | M5 | `backend/src/controllers/uploadController.ts`; `backend/src/lib/s3.ts` | 3/03 Media phone handoff | Desk editor | B:stories 're-encodes pictures and refuses anything else'; missing: audio, video, library screen | partial |
| R4-107 | Media: crop with focal point | M5 | none | 6/08 Story Regions | Desk editor | none yet | todo |
| R4-108 | Media: caption | M5 | none | 3/03 Media phone handoff | Desk editor | Main story picture caption flows through extraction, corrections and public story; B:extraction printed photos and B:story-desk caption release; other media pending | partial |
| R4-109 | Media: alt text | M5 | none | 3/03 Media phone handoff | Desk editor | B:stories 'changes nothing when publish-now is blocked' (MISSING_ALT); missing: editing screen | partial |
| R4-110 | Media: credit | M5 | none | 3/03 Media phone handoff | Desk editor | none yet | todo |
| R4-111 | Media: rights record | M5 | none | gap | Desk editor | none yet | todo |
| R4-112 | Media: replace a version | M5 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R4-113 | Media: order within a gallery | M5 | none | 1/09 Gallery | Desk editor | none yet | todo |
| R4-114 | Media: poster image for video | M5 | none | 1/09 Gallery | Desk editor | none yet | todo |
| R4-115 | Media: subtitles for video | M5 | none | 1/09 Gallery | Desk editor | none yet | todo |
| R4-116 | Media: embed allowlist | M5 | none | gap | ADMIN | none yet | todo |
| R4-117 | Media: usage graph (where each file is used) | M5 | none | 5/18 Media empty | Desk editor | none yet | todo |
| R4-118 | Media: revoke a file | M5 | none | 5/18 Media empty | ADMIN | none yet | todo |
| R4-119 | Media: rebuild derivatives | M5 | none | 5/18 Media empty | ADMIN | none yet | todo |
| R4-120 | Pages: home blocks | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-121 | Pages: menus | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-122 | Pages: footer | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-123 | Pages: social links | M5 | none | gap | Admin (Sharing) | none yet | todo |
| R4-124 | Pages: notices | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-125 | Pages: static pages | M5 | `frontend/src/app/about/[role]/page.tsx (static)` | 1/12 Team | Admin (Pages) | none yet | todo |
| R4-126 | Pages: staff roles listing | M5 | none | 1/12 Team | Admin (Users) | none yet | todo |
| R4-127 | Pages: timeline | M5 | none | 1/11 Achievements | Admin (Pages) | none yet | todo |
| R4-128 | Pages: SEO defaults | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-129 | Pages: preview as phone and desktop | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-130 | Pages: timed activation | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-131 | Pages: rollback | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-132 | Pages: broken-link checks | M5 | none | gap | Admin (Pages) | none yet | todo |
| R4-133 | Events: open and close registration | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-134 | Events: reschedule | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-135 | Events: cancel | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-136 | Events: triage registrations | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-137 | Events: deduplicate registrations | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-138 | Events: waitlist management | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-139 | Events: withdraw a registration | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-140 | Events: consent check before public results | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-141 | Events: private attendance export | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-142 | Events: approve results | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-143 | Events: approve gallery separately from results | M5 | none | gap | Admin (Events) | none yet | todo |
| R4-144 | Directory: releases | M5 | `backend/src/controllers/directoryController.ts`; `frontend/src/app/admin/directory/page.tsx` | 1/10 Directory | ADMIN | none yet | todo |
| R4-145 | Directory: listing verification | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-146 | Directory: owner update requests | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-147 | Directory: public field allowlist | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-148 | Directory: expiry | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-149 | Directory: renewal | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-150 | Directory: revoke | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-151 | Directory: takedown | M5 | none | 1/10 Directory | Admin (Directory) | none yet | todo |
| R4-152 | Directory: never publish private contact sheets | M5 | none | 1/10 Directory | policy | none yet | todo |
| R4-153 | Inbox: assign | M5 | none | 3/01 Queue | Desk editor | none yet | todo |
| R4-154 | Inbox: request information from submitter | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R4-155 | Inbox: flag spam | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R4-156 | Inbox: verify source | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R4-157 | Inbox: merge duplicate submissions | M5 | none | gap | Desk editor | none yet | todo |
| R4-158 | Inbox: convert into a linked draft | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R4-159 | Inbox: resolve | M5 | none | 3/01 Queue | Desk editor | none yet | todo |
| R4-160 | Inbox: reopen | M5 | none | 3/01 Queue | Desk editor | none yet | todo |
| R4-161 | Inbox: redact | M5 | none | gap | Desk editor | none yet | todo |
| R4-162 | Inbox: record contact permission | M5 | none | gap | Desk editor | none yet | todo |
| R4-163 | Inbox: record follow-up | M5 | none | gap | Desk editor | none yet | todo |
| R4-164 | Advertising: clients | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-165 | Advertising: leads | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-166 | Advertising: notes (private) | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-167 | Advertising: quotes | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-168 | Advertising: print and digital packages | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-169 | Advertising: placements | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-170 | Advertising: dates | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-171 | Advertising: assets | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R4-172 | Advertising: destination checks | M5 | none | gap | Sales | none yet | todo |
| R4-173 | Advertising: conflict preview | M5 | none | gap | Sales | none yet | todo |
| R4-174 | Advertising: sponsor label on placement | M5 | none | gap | Publisher | none yet | todo |
| R4-175 | Advertising: approval | M5 | none | gap | Publisher | none yet | todo |
| R4-176 | Advertising: pacing | M5 | none | gap | Sales | none yet | todo |
| R4-177 | Advertising: pause | M5 | none | gap | Sales | none yet | todo |
| R4-178 | Advertising: expiry | M5 | none | gap | Sales | none yet | todo |
| R4-179 | Advertising: payment status (tracked separately from campaign state) | M5 | none | gap | Sales | none yet | todo |
| R4-180 | Advertising: report export | M5 | none | gap | Sales | none yet | todo |
| R4-181 | Advertising: financial notes kept private from non-sales roles | M5 | none | gap | Sales | none yet | todo |
| R4-182 | Sharing: edit social links | M5 | none | 1/16 Contact | ADMIN | none yet | todo |
| R4-183 | Sharing: edit default share copy | M5 | none | gap | ADMIN | none yet | todo |
| R4-184 | Sharing: edit preview images | M5 | none | gap | ADMIN | none yet | todo |
| R4-185 | Readers can start WhatsApp or device sharing | M2 | none | 1/04 Article page 1 story | Public | none yet | todo |
| R4-186 | Staff can copy links | M5 | none | 1/04 Article page 1 story | Desk editor | none yet | todo |
| R4-187 | Staff can upload completed videos | M5 | none | 1/09 Gallery | Desk editor | none yet | todo |
| R4-188 | Users: invite | M3 | `backend/src/controllers/usersController.ts (no invite flow)` | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-189 | Users: activate | M1 | none | States 23 People no access | ADMIN | none yet | todo |
| R4-190 | Users: suspend | M1 | none | 3/11 People and permissions | ADMIN | B:policy 'suspension revokes sessions and restoring needs a fresh login'; missing: admin or reader screen has no automated test | partial |
| R4-191 | Users: restore | M1 | none | 5/24 Recovery empty | ADMIN | B:policy 'suspension revokes sessions and restoring needs a fresh login'; missing: admin or reader screen has no automated test | partial |
| R4-192 | Users: reset access | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-193 | Users: revoke sessions | M1 | none | 3/11 People and permissions | ADMIN | B:auth 'lists and revokes only the user's own sessions'; B:policy 'suspension revokes sessions'; missing: admin revoking another user's session directly | partial |
| R4-194 | Users: grant and revoke roles | M1 | `backend/src/routes/users.ts (PUT /role)` | 3/11 People and permissions | ADMIN | B:policy 'changes a role, but not your own admin access'; missing: granting and revoking grants through the API | partial |
| R4-195 | Users: grant and revoke scopes | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-196 | Users: preview effective rights | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-197 | Users: transfer tasks | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-198 | Users: review access history | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R4-199 | Operations: audit search | M6 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R4-200 | Operations: audit export | M6 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R4-201 | Operations: job health | M5 | none | 3/01 Queue | ADMIN | none yet | todo |
| R4-202 | Operations: dead-letter list | M5 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R4-203 | Operations: cost and usage caps | M5 | none | gap | ADMIN | none yet | todo |
| R4-204 | Operations: extraction settings | M5 | none | gap | ADMIN | none yet | todo |
| R4-205 | Operations: AI provider and model selection | M5 | none | gap | ADMIN | none yet | todo |
| R4-206 | Operations: prompt versions | M5 | none | gap | ADMIN | none yet | todo |
| R4-207 | Operations: feature flags | M5 | none | gap | ADMIN | none yet | todo |
| R4-208 | Operations: notifications | M5 | none | gap | ADMIN | none yet | todo |
| R4-209 | Operations: storage usage | M5 | none | gap | ADMIN | none yet | todo |
| R4-210 | Operations: backup status | M6 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R4-211 | Operations: documented recovery | M6 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R4-212 | Analytics: issue opens | M5 | none | gap | Analyst | none yet | todo |
| R4-213 | Analytics: downloads | M5 | none | gap | Analyst | none yet | todo |
| R4-214 | Analytics: page reads | M5 | none | gap | Analyst | none yet | todo |
| R4-215 | Analytics: story reads | M5 | none | gap | Analyst | none yet | todo |
| R4-216 | Analytics: share clicks (clicks, not confirmed shares) | M5 | none | gap | Analyst | none yet | todo |
| R4-217 | Analytics: empty searches | M5 | none | 5/04 Search nothing found | Analyst | none yet | todo |
| R4-218 | Analytics: submissions | M5 | none | gap | Analyst | none yet | todo |
| R4-219 | Analytics: returning readership | M5 | none | gap | Analyst | none yet | todo |
| R4-220 | Analytics: sponsor clicks | M5 | none | gap | Analyst | none yet | todo |
| R4-221 | Analytics: corrections | M5 | none | gap | Analyst | none yet | todo |
| R4-222 | Analytics: time saved (metric definition required) | M5 | none | gap | Analyst | none yet | todo |
| R4-223 | Analytics: date filters | M5 | none | gap | Analyst | none yet | todo |
| R4-224 | Analytics: privacy-safe exports | M5 | none | gap | Analyst | none yet | todo |
| R4-225 | Analytics: distinguish clicks from confirmed shares in every report | M5 | none | gap | Analyst | none yet | todo |
| R4-226 | Every admin can operate every module, including roles, integrations, schedules, publishing and recovery, under the same policy | M5 | none | 3/01 Queue | ADMIN | B:policy 'covers every principal in the brief and every permission for admin'; missing: the modules themselves | partial |
| R4-227 | Simple Hindi daily view for the owner | M5 | none | 3/01 Queue; 4/01 Queue | ADMIN | none yet | todo |
| R4-228 | Advanced controls available alongside the simple view with the same policy enforcement | M5 | none | 3/01 Queue | ADMIN | none yet | todo |
| R4-229 | Each screen shows one clear next action | M5 | none | 3/01 Queue | all roles | none yet | todo |
| R4-230 | Each screen shows counts | M5 | none | 3/01 Queue | all roles | none yet | todo |
| R4-231 | Each blocked action shows a “why blocked” reason | M5 | none | 3/09 Conflict | all roles | B:policy 'presets' (reason in Hindi); B:stories 'changes nothing when publish-now is blocked'; missing: admin or reader screen has no automated test | partial |
| R4-232 | Persistent progress for long operations | M5 | none | States 20 Upload running | all roles | none yet | todo |
| R4-233 | Actionable retry on failures (दोबारा कोशिश करें) | M5 | none | States 10 Paper load failure | all roles | none yet | todo |
| R4-234 | Keyboard shortcuts for admin actions | M5 | none | gap | all roles | none yet | todo |
| R4-235 | Drafts survive a page refresh | M5 | none | 3/02 Quick article | all roles | none yet | todo |
| R4-236 | Unsaved-change protection on navigation | M5 | none | 3/02 Quick article | all roles | none yet | todo |
| R4-237 | Conflict resolution UI for concurrent edits | M5 | none | 3/09 Conflict | all roles | none yet | todo |
| R4-238 | Review links are restricted to authorized reviewers | M5 | none | 3/10 Revisions | Reviewer | none yet | todo |
| R4-239 | Owner never has to manage technical queues to publish manually | M5 | none | 3/01 Queue | ADMIN | none yet | todo |
| R4-240 | Administrative capabilities are real persisted workflows, never screens alone | M1 | none | n/a | n/a (process) | none yet | todo |
| R4-241 | Admin views show a clear next action when the owner has nothing to do | M1 | none | 3/01 Queue | ADMIN | none yet | todo |

## R5. Section 5: authorization at the command boundary

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R5-01 | Centralized deny-by-default policy check for every command | M1 | `backend/src/middleware/auth.ts (authenticate/requireAdmin only)` | n/a | policy | B:policy 'presets' (unknown permission denied); B:issues 'allows each command by role and refuses the rest'; B:stories 'allows each command by role and refuses the rest'; missing: no test enumerates every route | partial |
| R5-02 | Policy checks actor, permission, resource, assignment, field, lifecycle and scope | M1 | none | n/a | policy | B:policy 'presets', 'assigned and own rights...', 'keeps each scope with its own grant'; missing: field-level checks | partial |
| R5-03 | Generate a machine-readable permission catalog | M1 | none | n/a | policy | B:policy 'covers every principal in the brief and every permission for admin' | done |
| R5-04 | Effective allowedActions returned with human-readable reasons | M1 | none | n/a | policy | B:policy 'presets' (reason and reasonHi), 'covers every principal...' | done |
| R5-05 | Generate an admin matrix (role by action) | M1 | none | n/a | policy | none yet | todo |
| R5-06 | Positive and negative policy tests for every permission | M1 | none | n/a | policy | B:policy 'presets'; missing: a pair for every permission (one per role only) | partial |
| R5-07 | Enforce policy on REST endpoints | M1 | `backend/src/routes/ (requireAdmin only)` | n/a | policy | B:issues 'allows each command by role and refuses the rest'; B:stories 'allows each command by role and refuses the rest'; B:extraction; missing: the remaining routes | partial |
| R5-08 | Enforce policy on file URLs | M1 | none | n/a | policy | B:issues 'allows each command by role and refuses the rest'; 'can be previewed by staff...'; B:stories 'shows nothing of a draft or withdrawn story' | done |
| R5-09 | Enforce policy on exports | M1 | none | n/a | policy | none yet | todo |
| R5-10 | Enforce policy on search | M1 | none | n/a | policy | Anonymous search remains public-only; B:story-desk covers access in SQL for staff story search; other staff searches pending | partial |
| R5-11 | Enforce policy on bulk actions | M1 | none | n/a | policy | B:extraction 'makes drafts once, from verified stories only, and publishes nothing'; B:story-desk 'returns a result for each bulk action'; other bulk actions pending | partial |
| R5-12 | Enforce policy on background jobs | M1 | none | n/a | policy | B:stories 'checks permission, text and blockers again when the time comes'; missing: only scheduled release; extraction jobs not tested | partial |
| R5-13 | Enforce policy on administrative commands | M1 | none | n/a | policy | B:policy 'a delegated user manager cannot touch admins or mint them'; missing: other admin commands | partial |
| R5-14 | UI visibility is never the only protection | M1 | `frontend/src/app/admin/AdminGuard.tsx (UI guard only)` | n/a | policy | B:issues 'allows each command by role and refuses the rest'; B:stories 'allows each command by role and refuses the rest'; missing: the remaining routes | partial |
| R5-15 | Role: Public / existing VIEWER reads published content and permitted downloads, submits forms, manages own preferences, sees private receipt via verified access | M1 | `backend/src/routes/auth.ts` | 1/01 Home | Public | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights | partial |
| R5-16 | Role: Contributor creates assigned drafts and submissions, edits own returned work, uploads and submits for review | M1 | none | 3/02 Quick article | Contributor | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for contributor | partial |
| R5-17 | Role: Reviewer/adviser views assigned revisions, annotates and suggests only | M1 | none | 3/10 Revisions | Reviewer | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for reviewer | partial |
| R5-18 | Role: Desk editor edits assigned desk drafts, assigns, classifies, verifies, resolves suggestions and requests approval | M1 | none | 3/06 Import two-page story | Desk editor | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for desk_editor | partial |
| R5-19 | Role: Production operator handles assigned editions, files, extraction, proofing and draft preparation with no release rights | M1 | none | 3/04 Upload 2 pages failed | Production operator | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for production_operator | partial |
| R5-20 | Role: Publisher gets explicitly granted approvals, scheduling, publication, corrections and withdrawal for scoped channels | M1 | none | 3/08 Schedule | Publisher | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for publisher | partial |
| R5-21 | Role: Sales works assigned leads, clients, campaigns and reports with no newsroom authority | M1 | none | 1/15 Advertise | Sales | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for sales | partial |
| R5-22 | Role: Analyst sees aggregated reports only | M1 | none | n/a | Analyst | B:policy 'presets' (one allowed, one denied for this role); missing: the rest of the role's listed rights; B:story-desk assignment and scope checks for analyst | partial |
| R5-23 | Role: ADMIN has all manageable resources and actions, including self-approval, role administration, settings and overrides | M1 | `backend/src/middleware/auth.ts (requireAdmin)` | 5/ States 23 People no access | ADMIN | B:policy 'covers every principal...' and 'explicit deny wins for delegated roles but not for admin' | done |
| R5-24 | Role: Website jobs run limited task-scoped operations (extraction, OCR, draft proposals, authorized schedules, previews, indexing, cache updates) with no approval or publication rights | M1 | none | n/a | Website job | B:policy 'presets' (website_job); missing: each job's scope | partial |
| R5-25 | Allow custom roles and multiple role assignments per user | M1 | `backend/prisma/schema.prisma (Role enum VIEWER/ADMIN only)` | 3/11 People and permissions | ADMIN | B:policy 'keeps each scope with its own grant'; missing: custom role creation | partial |
| R5-26 | Scopes are paired to their grant so combining roles cannot widen unrelated permissions | M1 | none | 3/11 People and permissions | ADMIN | B:policy 'keeps each scope with its own grant' | done |
| R5-27 | Explicit denies win for delegated roles | M1 | none | 3/11 People and permissions | ADMIN | B:policy 'explicit deny wins for delegated roles but not for admin' | done |
| R5-28 | Explicit deny does not override ADMIN | M1 | none | n/a | ADMIN | B:policy 'explicit deny wins for delegated roles but not for admin' | done |
| R5-29 | Protect the last active admin transactionally (no path removes the last admin) | M1 | none | 5/23 People no access | ADMIN | B:policy 'two admins removing each other leave one', 'the lock and count block the second removal' | done |
| R5-30 | Invitations expire | M1 | none | 3/11 People and permissions | ADMIN | none yet | todo |
| R5-31 | Existing ADMIN accounts keep full access through the migration | M1 | `backend/prisma/migrations/20260719225918_add_user_auth/migration.sql` | n/a | ADMIN | `npm run rehearse` (backend) (every legacy admin keeps every action) | done |
| R5-32 | Existing VIEWER accounts never gain editorial access through signup | M1 | `backend/src/controllers/authController.ts` | n/a | policy | `npm run rehearse` (backend) (legacy viewers get no draft or publication action); B:auth 'register and login keep the old response shape' | done |
| R5-33 | Require MFA for privileged accounts | M1 | none | 3/11 People and permissions | ADMIN | B:auth 'two-step verification' (4 tests) | done |
| R5-34 | Secure account recovery | M1 | none | 5/24 Recovery empty | all roles | B:auth 'a code and a recovery code each work once'; missing: password recovery | partial |
| R5-35 | Sessions are revocable | M1 | none | 3/11 People and permissions | ADMIN | B:auth 'logout revokes the session', 'lists and revokes only the user's own sessions' | done |
| R5-36 | Recheck rights when queued work executes | M1 | none | n/a | system | B:stories 'checks permission, text and blockers again when the time comes'; missing: only scheduled release; extraction jobs not tested | partial |
| R5-37 | Suspend background jobs whose authority has lapsed | M1 | none | 3/01 Queue | system | B:stories 'checks permission, text and blockers again when the time comes'; missing: only scheduled release; extraction jobs not tested | partial |
| R5-38 | No readable secrets, passwords or tokens in the UI, API or logs | M1 | `backend/src/controllers/authController.ts (passwordHash field)` | n/a | policy | B:auth (token, TOTP secret, recovery codes stored hashed or encrypted); missing: UI and log sweep | partial |
| R5-39 | Audit history cannot be edited, even by admins | M1 | none | 3/12 Recovery | system | B:foundations 'cannot be updated, deleted or truncated' | done |
| R5-40 | Rotate credentials through protected settings only | M1 | none | gap | ADMIN | none yet | todo |
| R5-41 | Audit log records actor, reason, resource and correlation ID | M1 | none | 3/12 Recovery | system | B:issues 'walks the states and refuses every illegal edge' (actor and reason); missing: correlation ID not asserted | partial |
| R5-42 | Audit log records transition and redacted diff | M1 | none | 3/12 Recovery | system | B:extraction 'edits, verifies, excludes and reopens with version and state checks' (diff holds no story text); missing: transition record on every command | partial |
| R5-43 | Exceptional decisions are recorded without disabling integrity checks | M1 | none | n/a | ADMIN | B:bugs 'cannot be promoted without an audited override'; missing: other exceptional decisions | partial |

## R6. Section 6: QuarkXPress and PDF to many stories

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R6-01 | Prepress: Hindi one-page guide for the export route | M4 | none | gap | all staff roles | Hindi prepress guide in the upload form and docs/print-intake.md | partial |
| R6-02 | Prepress: Hindi upload wizard | M4 | none | 3/04 Upload 2 pages failed | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-03 | Prepress: wizard records Quark version, OS, layout, edition, dates and source type | M4 | none | gap | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-04 | Prepress: guide recommends single pages in print order | M4 | none | gap | all staff roles | Hindi prepress guide in the upload form and docs/print-intake.md | partial |
| R6-05 | Prepress: guide recommends selectable Unicode text and embedded fonts where licensed | M4 | none | gap | all staff roles | Hindi prepress guide in the upload form and docs/print-intake.md | partial |
| R6-06 | Prepress: guide recommends high-quality images and stable paragraph styles | M4 | none | gap | all staff roles | Hindi prepress guide in the upload form and docs/print-intake.md | partial |
| R6-07 | Prepress: guide recommends tagged reading order via the Articles palette where available | M4 | none | gap | all staff roles | Hindi prepress guide in the upload form and docs/print-intake.md | partial |
| R6-08 | Prepress: verify the installed Quark version against the official references | M4 | none | n/a | Production operator | none yet | todo |
| R6-09 | Prepress: optional bundle of PDF, approved linked photos and a validated manifest | M4 | none | gap | Production operator | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-10 | Prepress: JSON/CSV manifest of story ID, headline, byline, text path, page labels, frame order, caption and asset IDs | M4 | none | gap | Production operator | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-11 | Prepress: manifest validator | M4 | none | n/a | Production operator | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-12 | Prepress: supply a sample manifest and validator | M4 | none | n/a | n/a (process) | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-13 | Prepress: accept supported text exports as supplementary evidence | M4 | none | gap | Production operator | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-14 | Tagged reading order is treated as a hint, never as the article boundary | M4 | none | n/a | policy | Tag order is retained and only breaks close geometry ties. Validated supplementary hints are retained on matched sources. | partial |
| R6-15 | Native projects: recognize QXP and legacy project inputs | M4 | none | n/a | Production operator | Separate streamed Quark signature and archive key; B:intake and W:intake_offline | partial |
| R6-16 | Native projects: detect configured capabilities before attempting conversion | M4 | none | n/a | system | none yet | todo |
| R6-17 | Native projects: local bridge with job status, output validation and handoff to the PDF pipeline, only if a licensed Quark install and documented automation route exist | M4 | none | n/a | Website job | none yet | todo |
| R6-18 | Native projects: otherwise store the project privately | M4 | none | n/a | Production operator | Separate streamed Quark signature and archive key; B:intake and W:intake_offline | partial |
| R6-19 | Native projects: enter NEEDS_EXPORT when conversion is unavailable | M4 | none | 5/21 Upload stopped | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-20 | Native projects: explain the precise export step in Hindi | M4 | none | gap | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-21 | Native projects: staff attach the PDF to the job without restarting it | M4 | none | gap | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-22 | Native projects: never assume a project is a ZIP | M4 | none | n/a | policy | Separate streamed Quark signature and archive key; B:intake and W:intake_offline | partial |
| R6-23 | Native projects: never advertise native conversion based on a filename | M4 | none | n/a | policy | Separate streamed Quark signature and archive key; B:intake and W:intake_offline | partial |
| R6-24 | Actionable state: missing fonts | M4 | none | gap | Production operator | none yet | todo |
| R6-25 | Actionable state: broken links | M4 | none | gap | Production operator | none yet | todo |
| R6-26 | Actionable state: unavailable licence | M4 | none | gap | Production operator | none yet | todo |
| R6-27 | Actionable state: unsupported version | M4 | none | gap | Production operator | none yet | todo |
| R6-28 | Actionable state: protected PDF | M4 | none | 5/10 Paper load failure | Production operator | W:preflight 'encrypted'. Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-29 | Keep print production files private | M4 | none | n/a | policy | Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-30 | Ingest: resumable uploads | M4 | none | States 21 Upload stopped | Production operator | B:issues 'resumes, accepts a resent part...' | done |
| R6-31 | Ingest: size, type and signature checks | M4 | `backend/src/middleware/upload.ts` | 3/04 Upload 2 pages failed | Production operator | B:issues 'resumes...' and 'refuses non-PDF names and bytes...' | done |
| R6-32 | Ingest: safe archive paths | M4 | none | n/a | system | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-33 | Ingest: decompression quotas | M4 | none | n/a | system | W:intake_offline validates bundle quotas, paths, row errors and supplementary text; downloadable sample | partial |
| R6-34 | Ingest: quarantine before parsing | M4 | none | 5/21 Upload stopped | system | W:jobs 'bad_file_is_rejected...'; B:issues 'shows nothing of an unreleased or withdrawn issue'. Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-35 | Ingest: malware scanning | M4 | none | n/a | system | Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-36 | Ingest: isolated parsing with resource limits | M4 | none | n/a | Website job | Worker job deadlines, one claimed job per process, two OCR tasks, render caps and existing container memory limit | partial |
| R6-37 | Ingest: checksum per source | M4 | none | n/a | system | B:issues 'rejects bytes that differ from the declared checksum' | done |
| R6-38 | Ingest: immutable source version | M4 | none | 3/10 Revisions | system | B:issues 'resumes...' and 'can be rolled back by uploading the earlier file again' | done |
| R6-39 | Ingest: deduplicate by issue plus checksum | M4 | none | 3/09 Conflict | system | B:issues 'refuses non-PDF names and bytes, and a second copy of the same file' | done |
| R6-40 | Ingest: page count check | M4 | none | 3/04 Upload 2 pages failed | system | W:jobs 'success_previews_come_before_text' (page count). Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-41 | Ingest: detect missing pages | M4 | none | 3/04 Upload 2 pages failed | system | Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-42 | Ingest: detect repeated pages | M4 | none | 3/04 Upload 2 pages failed | system | W:preflight 'duplicate_spread_rotation_and_trim' | done |
| R6-43 | Ingest: detect double spreads | M4 | none | 3/04 Upload 2 pages failed | system | W:preflight 'duplicate_spread_rotation_and_trim' | done |
| R6-44 | Ingest: detect rotation | M4 | none | gap | system | W:preflight 'duplicate_spread_rotation_and_trim' | done |
| R6-45 | Ingest: detect trim | M4 | none | gap | system | W:preflight 'duplicate_spread_rotation_and_trim', 'trim_from_crop_marks' | done |
| R6-46 | Ingest: detect protected files | M4 | none | 5/10 Paper load failure | system | W:preflight 'encrypted' | done |
| R6-47 | Ingest: detect mismatched month | M4 | none | 3/09 Conflict | system | Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-48 | Ingest: generate cover image | M4 | `backend/src/controllers/editionsController.ts (coverImage field only)` | 6/04 Issue Cover | Website job | B:issues 'serves a live issue...' (cover). Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-49 | Ingest: generate thumbnails | M4 | none | 6/09 Page Thumbnails | Website job | W:jobs 'success_previews_come_before_text' | done |
| R6-50 | Ingest: generate page previews | M4 | none | 1/07 Paper reader | Website job | W:jobs 'success_previews_come_before_text' | done |
| R6-51 | Ingest: keep a separate approved public PDF derivative | M4 | none | 3/08 Schedule | Publisher | Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-52 | Ingest: keep explicit page mappings | M4 | none | 3/07 Import link web story | system | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (page links). Validated, private preparation and separate PDF derivative. B:intake labels and quarantine; W:jobs mismatch coverage for reviewer. | partial |
| R6-53 | Text quality: extract glyphs, spans, fonts, coordinates, images and tags per region | M4 | none | 3/06 Import two-page story | Website job | W:extract 'unicode_hindi_is_read_natively'. Tag order is retained and only breaks close geometry ties. Validated supplementary hints are retained on matched sources. | partial |
| R6-54 | Text quality: inspect Unicode quality against the rendered page | M4 | none | 3/06 Import two-page story | Website job | W:extract 'broken_to_unicode_goes_to_ocr' | done |
| R6-55 | Text quality: detect broken ToUnicode | M4 | none | 5/10 Paper load failure | Website job | W:extract 'broken_to_unicode_goes_to_ocr' | done |
| R6-56 | Text quality: detect legacy Hindi encodings (Kruti Dev, Chanakya) where evidenced | M4 | none | gap | Website job | W:legacy (pairs table); W:extract 'legacy_font_is_converted' | done |
| R6-57 | Text quality: detect outlined text | M4 | none | gap | Website job | Outline OCR and mixed-script marking preserve original text, confidence and polygons; W:intake_layout fixture needs the PDF/OCR runtime | partial |
| R6-58 | Text quality: detect raster scans | M4 | none | gap | Website job | W:extract 'scanned_page' | done |
| R6-59 | Text quality: detect invisible duplicate text layers | M4 | none | gap | Website job | W:extract 'invisible_and_duplicate_layers' | done |
| R6-60 | Text quality: detect mixed-script blocks | M4 | none | gap | Website job | W:extract 'mixed_hindi_english'. Outline OCR and mixed-script marking preserve original text, confidence and polygons; W:intake_layout fixture needs the PDF/OCR runtime | partial |
| R6-61 | Text quality: use a verified font-specific mapping only where validated | M4 | none | n/a | Website job | W:extract 'unvalidated_legacy_font_goes_to_ocr', 'legacy_font_is_converted' | done |
| R6-62 | Text quality: render and run Hindi+English OCR for affected regions only | M4 | none | 3/06 Import two-page story | Website job | W:extract 'unvalidated_legacy_font_goes_to_ocr'; missing: proof that only the affected region is OCRed on a mixed page | partial |
| R6-63 | Text quality: deskew before OCR | M4 | none | gap | Website job | W:extract 'scanned_page' (DESKEWED, ORIENTATION_CORRECTED) | done |
| R6-64 | Text quality: orientation correction before OCR | M4 | none | gap | Website job | W:extract 'scanned_page' (DESKEWED, ORIENTATION_CORRECTED) | done |
| R6-65 | Text quality: retain raw text, normalized text, engine version, confidence and bounding geometry | M4 | none | n/a | Website job | W:extract 'legacy_font_is_converted', 'unicode_hindi_is_read_natively'; W:jobs 'import_reads_every_page...'. Outline OCR and mixed-script marking preserve original text, confidence and polygons; W:intake_layout fixture needs the PDF/OCR runtime | partial |
| R6-66 | Text quality: never transliterate unreadable text into invented copy | M4 | none | n/a | policy | W:legacy 'code_without_a_seen_glyph_is_reported_not_guessed' | done |
| R6-67 | Text quality: avoid duplicated OCR and native text layers | M4 | none | n/a | Website job | W:extract 'broken_to_unicode_goes_to_ocr', 'invisible_and_duplicate_layers' | done |
| R6-68 | Layout: infer columns, separators and whitespace | M4 | none | 3/06 Import two-page story | Website job | W:layout 'two_columns_and_a_story_below_a_rule'; W:extract 'a_line_does_not_cross_a_drawn_column_rule' | done |
| R6-69 | Layout: infer text blocks and heading hierarchy | M4 | none | 3/06 Import two-page story | Website job | W:layout 'two_columns...' (headline, byline, body). Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-70 | Layout: infer bylines and datelines | M4 | none | 3/06 Import two-page story | Website job | W:layout 'two_columns...', 'a_coloured_subheading...is_not_a_byline'. Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-71 | Layout: pair photos with captions | M4 | none | 3/03 Media phone handoff | Website job | W:layout 'one_caption_line_under_two_pictures' | done |
| R6-72 | Layout: infer reading order | M4 | none | 3/06 Import two-page story | Website job | W:layout 'two_columns_and_a_story_below_a_rule', 'a_continued_story_is_joined' | done |
| R6-73 | Layout: handle sidebars | M4 | none | 3/05 Import ad beside news | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-74 | Layout: handle several briefs under one heading | M4 | none | 3/06 Import two-page story | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-75 | Layout: handle horizontal banners | M4 | none | 3/05 Import ad beside news | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-76 | Layout: handle multi-column headings | M4 | none | 3/06 Import two-page story | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-77 | Layout: handle pull quotes | M4 | none | 3/06 Import two-page story | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-78 | Layout: handle recurrent mastheads | M4 | none | 3/05 Import ad beside news | Website job | W:layout 'a_line_repeated_on_many_pages_is_furniture' | done |
| R6-79 | Layout: handle folios | M4 | none | 3/05 Import ad beside news | Website job | W:layout 'two_columns...' (FOLIO), 'a_line_repeated...' | done |
| R6-80 | Layout: handle ads | M4 | none | 3/05 Import ad beside news | Website job | W:layout 'boxed_advert_is_not_a_story', 'advertisement_page_has_no_stories' | done |
| R6-81 | Layout: handle invitations | M4 | none | 3/05 Import ad beside news | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-82 | Layout: handle notices | M4 | none | 3/05 Import ad beside news | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-83 | Layout: handle paid content | M4 | none | 3/05 Import ad beside news | Website job | Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-84 | Layout: classify every meaningful region as assigned, excluded with reason, or unresolved | M4 | none | 3/05 Import ad beside news | Website job | W:layout 'two_columns...' (nothing vanishes), 'a_page_where_nothing_was_read_is_still_listed'. Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-85 | Layout: exclusions stay inspectable | M4 | none | 3/05 Import ad beside news | Desk editor | B:extraction 'shows a run and a page...' (excluded count). Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-86 | Layout: ads never silently become editorial stories | M4 | none | 3/05 Import ad beside news | policy | W:layout 'boxed_advert...', 'a_picture_that_is_an_advert'. Frame and story layout preserve headings and blocks; W:intake_layout fixtures and existing W:layout regression checks | partial |
| R6-87 | Assembly: group blocks by geometry, style, tagged order and source hints | M4 | none | 3/06 Import two-page story | Website job | W:layout. Tag order is retained and only breaks close geometry ties. Validated supplementary hints are retained on matched sources. | partial |
| R6-88 | Assembly: detect continuation marker “शेष पृष्ठ 7 पर” | M4 | none | 3/07 Import link web story | Website job | W:layout 'a_continued_story_is_joined' | done |
| R6-89 | Assembly: detect continuation marker “पृष्ठ 1 से आगे” | M4 | none | 3/07 Import link web story | Website job | W:layout 'a_continued_story_is_joined' | done |
| R6-90 | Assembly: match continuations using page references, subject, byline and context | M4 | none | 3/07 Import link web story | Website job | W:layout 'a_continued_story_is_joined'. Continuation ranking uses byline and subject plus print labels. Conflicting bylines, headline dates/numbers and doubtful photo pairings are flagged. | partial |
| R6-91 | Assembly: flag ambiguous joins | M4 | none | 3/09 Conflict | Website job | W:layout 'a_join_on_the_title_alone_is_flagged' | done |
| R6-92 | Assembly: flag missing tails | M4 | none | 3/09 Conflict | Website job | W:layout 'a_continuation_that_is_not_there_is_flagged' | done |
| R6-93 | Assembly: flag conflicting names | M4 | none | 3/09 Conflict | Website job | Continuation ranking uses byline and subject plus print labels. Conflicting bylines, headline dates/numbers and doubtful photo pairings are flagged. | partial |
| R6-94 | Assembly: flag conflicting dates | M4 | none | 3/09 Conflict | Website job | Continuation ranking uses byline and subject plus print labels. Conflicting bylines, headline dates/numbers and doubtful photo pairings are flagged. | partial |
| R6-95 | Assembly: flag conflicting numbers | M4 | none | 3/09 Conflict | Website job | Continuation ranking uses byline and subject plus print labels. Conflicting bylines, headline dates/numbers and doubtful photo pairings are flagged. | partial |
| R6-96 | Assembly: flag photo associations for review | M4 | none | 3/03 Media phone handoff | Website job | Continuation ranking uses byline and subject plus print labels. Conflicting bylines, headline dates/numbers and doubtful photo pairings are flagged. | partial |
| R6-97 | Assembly: one story across several pages | M4 | none | 3/06 Import two-page story | Website job | W:layout 'a_continued_story_is_joined' | done |
| R6-98 | Assembly: several stories on one page | M4 | none | 3/06 Import two-page story | Website job | W:layout 'two_columns_and_a_story_below_a_rule' | done |
| R6-99 | Assembly: shared images between stories | M4 | none | 3/03 Media phone handoff | Website job | Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-100 | Assembly: a story appearing in several issues | M4 | none | 3/09 Conflict | Website job | Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-101 | Assembly: store ordered source spans with source version, page ID, normalized polygon, rotation transform, block ID, text offsets, method and warnings | M4 | none | n/a | Website job | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (page and box). Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-102 | Assembly: preserve original attribution and paragraph order | M4 | none | 3/06 Import two-page story | Website job | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (paragraph order). Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-103 | Draft: faithful transcript produced first | M4 | none | 3/06 Import two-page story | Website job | B:extraction 'makes drafts once, from verified stories only, and publishes nothing'. Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-104 | Draft: optional cleaned-copy suggestion (separate from transcript) | M4 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R6-105 | Draft: optional headline variants suggestion | M4 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R6-106 | Draft: optional summary suggestion | M4 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R6-107 | Draft: optional English digest suggestion | M4 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R6-108 | Draft: optional hashtags suggestion | M4 | none | gap | Desk editor | none yet | todo |
| R6-109 | Draft: optional SEO suggestion | M4 | none | gap | Desk editor | none yet | todo |
| R6-110 | Draft: optional entities suggestion | M4 | none | gap | Desk editor | none yet | todo |
| R6-111 | Draft: optional categories suggestion | M4 | none | gap | Desk editor | none yet | todo |
| R6-112 | Draft: every factual suggestion is traceable to source spans | M4 | none | n/a | policy | none yet | todo |
| R6-113 | Draft: unknown fields stay empty | M4 | none | n/a | policy | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (author and excerpt stay empty) | done |
| R6-114 | Draft: match aliases carefully | M4 | none | gap | Desk editor | none yet | todo |
| R6-115 | Draft: never auto-merge similar names | M4 | none | 3/09 Conflict | policy | none yet | todo |
| R6-116 | Draft: structured validation of model output | M4 | none | n/a | Website job | none yet | todo |
| R6-117 | Draft: versioned prompts | M4 | none | n/a | ADMIN | none yet | todo |
| R6-118 | Draft: provider adapters | M4 | none | n/a | Website job | none yet | todo |
| R6-119 | Draft: embedded instructions in source are treated as content | M4 | none | n/a | policy | none yet | todo |
| R6-120 | Draft: no external processing of private material without configuration and authorization | M4 | none | n/a | policy | none yet | todo |
| R6-121 | Proof desk desktop: original page with numbered colour and label overlays | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-122 | Proof desk desktop: candidate list beside the page | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-123 | Proof desk desktop: editable story beside the page | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-124 | Proof desk mobile: source and text tabs stay synchronized | M4 | none | 4/06 Import two-page story | Desk editor | none yet | todo |
| R6-125 | Proof desk: draw and resize boxes | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-126 | Proof desk: keyboard alternatives for box drawing and resizing | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-127 | Proof desk: split | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'splits and merges, keeping the originals'; missing: admin or reader screen has no automated test | partial |
| R6-128 | Proof desk: join | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'splits and merges, keeping the originals'; missing: admin or reader screen has no automated test | partial |
| R6-129 | Proof desk: reorder | M4 | none | 3/06 Import two-page story | Desk editor | F:desk 'reordering sends the new order of every block'; missing: admin or reader screen has no automated test | partial |
| R6-130 | Proof desk: relink continuation | M4 | none | 3/07 Import link web story | Desk editor | none yet | todo |
| R6-131 | Proof desk: crop a region | M4 | none | 6/08 Story Regions | Desk editor | none yet | todo |
| R6-132 | Proof desk: detach a wrongly paired photo | M4 | none | 3/03 Media phone handoff | Desk editor | none yet | todo |
| R6-133 | Proof desk: re-OCR a region | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-134 | Proof desk: mark a region as ad | M4 | none | 3/05 Import ad beside news | Desk editor | none yet | todo |
| R6-135 | Proof desk: restore an excluded region | M4 | none | 3/05 Import ad beside news | Desk editor | B:extraction 'edits, verifies, excludes and reopens with version and state checks' (reopen); missing: admin or reader screen has no automated test | partial |
| R6-136 | Proof desk: compare transcript with draft | M4 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R6-137 | Proof desk: undo | M4 | none | 3/12 Recovery | Desk editor | none yet | todo |
| R6-138 | Proof desk: next exception navigation | M4 | none | 3/01 Queue | Desk editor | none yet | todo |
| R6-139 | Proof desk: clicking text locates the print region and vice versa | M4 | none | 3/06 Import two-page story | Desk editor | none yet | todo |
| R6-140 | Proof desk counts: unassigned regions | M4 | none | 3/01 Queue | Desk editor | B:extraction 'shows a run and a page with their blocks and counts'; missing: admin or reader screen has no automated test | partial |
| R6-141 | Proof desk counts: suspected missing stories | M4 | none | 3/01 Queue | Desk editor | none yet | todo |
| R6-142 | Proof desk counts: ads | M4 | none | 3/01 Queue | Desk editor | B:extraction 'shows a run and a page with their blocks and counts'; missing: admin or reader screen has no automated test | partial |
| R6-143 | Proof desk counts: sensitive fields | M4 | none | 3/01 Queue | Desk editor | none yet | todo |
| R6-144 | Proof desk: critical flags must be explicitly resolved before release | M4 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R6-145 | Proof desk: owner reviews a clean batch in one operation | M4 | none | 3/08 Schedule | Publisher | none yet | todo |
| R6-146 | Proof desk: batch shows meaningful titles and previews | M4 | none | 3/08 Schedule | Desk editor | none yet | todo |
| R6-147 | Proof desk: batch clearly excludes exceptions | M4 | none | 3/05 Import ad beside news | Desk editor | none yet | todo |
| R6-148 | Reconciliation: exact reruns reuse prior results | M4 | none | n/a | system | W:extract 'cache'; W:jobs 'rerun_is_idempotent'; missing: reuse of editorial decisions across runs | partial |
| R6-149 | Reconciliation: compare changed editions by stable provenance, normalized similarity, print references and human decisions | M4 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R6-150 | Reconciliation: flag possible matches to standalone web stories | M4 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R6-151 | Reconciliation: offer link existing, new revision, keep separate or ignore | M4 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R6-152 | Reconciliation: never overwrite human edits | M4 | none | 3/09 Conflict | policy | W:jobs 'a_failed_page_gives_a_partial_run_and_a_retry_completes_it'; missing: comparison across separate runs | partial |
| R6-153 | Reconciliation: never publish duplicates | M4 | none | 3/09 Conflict | policy | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (drafts once); missing: duplicates across runs and against web stories | partial |
| R6-154 | Reconciliation: never silently detach old citations | M4 | none | 3/09 Conflict | policy | none yet | todo |
| R6-155 | Reconciliation: three-way diff of prior extraction, editorial changes and new extraction | M4 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R6-156 | Reconciliation: keep stable slugs | M4 | `backend/prisma/schema.prisma (Article.slug unique)` | 3/10 Revisions | system | none yet | todo |
| R6-157 | Reconciliation: keep old print evidence | M4 | none | n/a | system | none yet | todo |
| R6-158 | Quality: cache by source hash, page, stage, configuration and tool version | M4 | none | n/a | system | W:extract 'cache' (key: file hash, page, stage, settings, versions) | done |
| R6-159 | Quality: bound memory | M4 | none | n/a | system | Worker job deadlines, one claimed job per process, two OCR tasks, render caps and existing container memory limit | partial |
| R6-160 | Quality: bound concurrency | M4 | none | n/a | system | Worker job deadlines, one claimed job per process, two OCR tasks, render caps and existing container memory limit | partial |
| R6-161 | Quality: bound retries | M4 | none | n/a | system | W:jobs 'storage_failure_retries_then_dies' | done |
| R6-162 | Quality: bound provider spend | M4 | none | n/a | system | none yet | todo |
| R6-163 | Quality: offline extraction works without providers | M4 | none | n/a | system | W:extract (local text and OCR, no provider configured) | done |
| R6-164 | Quality: manual completion path for any stage | M4 | none | 3/06 Import two-page story | Desk editor | Run pause/resume, blocked and partial review handoff, and manual story recovery in the proof desk | partial |
| R6-165 | Quality: display cost estimates | M4 | none | 5/ States folder (estimate) | ADMIN | none yet | todo |
| R6-166 | Quality: display actual usage | M4 | none | n/a | ADMIN | none yet | todo |
| R6-167 | Quality: display partial failures | M4 | none | 5/10 Paper load failure | Production operator | B:extraction 'shows a run...' (failedPages). Run pause/resume, blocked and partial review handoff, and manual story recovery in the proof desk | partial |
| R6-168 | Evaluation: hand-labelled set built from authorized samples | M4 | none | n/a | ADMIN | none yet | todo |
| R6-169 | Evaluation metric: story precision and recall | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-170 | Evaluation metric: wrong merges and splits | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-171 | Evaluation metric: continuation accuracy | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-172 | Evaluation metric: Hindi character error rate | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-173 | Evaluation metric: exact names and numbers | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-174 | Evaluation metric: photo pairing accuracy | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-175 | Evaluation metric: ad leakage into stories | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-176 | Evaluation metric: unassigned content | M4 | none | n/a | Analyst | W:intake_offline evaluator and worker CLI geometry/transcript metrics | done |
| R6-177 | Evaluation metric: editing minutes per issue | M4 | none | n/a | Analyst | none yet | todo |
| R6-178 | Evaluation metric: cost per issue | M4 | none | n/a | Analyst | none yet | todo |
| R6-179 | Evaluation reports show denominators and failure examples | M4 | none | n/a | Analyst | Evaluator reports denominators, examples and explicit synthetic provenance; W:intake_offline | done |
| R6-180 | No production accuracy claims from synthetic fixtures | M4 | none | n/a | policy | Evaluator reports denominators, examples and explicit synthetic provenance; W:intake_offline | done |
| R6-181 | Recheck the QuarkXPress Articles palette reference against the installed release | M4 | none | n/a | n/a (process) | none yet | todo |
| R6-182 | Recheck the QuarkXPress PDF export reference against the installed release | M4 | none | n/a | n/a (process) | none yet | todo |
| R6-183 | A single upload is enough to begin the extraction workflow | M4 | `backend/src/controllers/uploadController.ts` | 3/04 Upload 2 pages failed | Production operator | B:extraction 'starts one run per ready file'. Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-184 | Keep source extraction separate from rewriting (extraction produces transcripts; drafts are a later stage) | M4 | none | n/a | policy | Shared photo regions, explicit links to an existing story, source provenance and a separate editable draft | partial |
| R6-185 | Provide a guided Quark export route plus optional structured inputs to improve accuracy | M4 | none | gap | Production operator | Edition upload form and resumable PDF handoff; B:intake and W:jobs Quark handoff | partial |
| R6-186 | The finished PDF alone must be enough to extract; Quark data is an optional later hint feeding the same candidate format, and nothing waits on it | M4 | none | n/a | system | W:jobs 'import_reads_every_page_and_assembles_once' | done |
| R6-187 | Never hard-code column counts, page numbers, section positions, coordinates or font sizes; infer them per page from rules, boxes, whitespace, relative type size, colour and bylines | M4 | none | n/a | system | Page-relative layout and shape tests. Geometry remains heuristic pending real-paper evaluation. | partial |
| R6-188 | Tune on one real issue and measure on the other untouched issue; report both; a drop between them is reported as overfitting | M4 | none | n/a | Analyst | none yet | todo |
| R6-189 | An uncertain boundary is flagged to the proof desk, and fixing a split, join or box there is a quick action | M4 | none | 3/06 Import two-page story | Desk editor | W:layout 'prose_with_a_phone_number...is_uncertain'; B:extraction 'splits and merges, keeping the originals'; missing: box fixing | partial |

## R7. Section 7: state machines and critical invariants

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R7-01 | Model separate lifecycles; do not overload a single status field | M2 | `backend/prisma/schema.prisma (Article.isPublished is the only publish flag)` | n/a | policy | none yet | todo |
| R7-02 | Typed commands drive every transition | M1 | none | n/a | policy | B:stories, B:issues, B:extraction command routes; missing: not every lifecycle | partial |
| R7-03 | Explicit transition tables stored as data (src/lib/machines/*.ts) | M1 | none | n/a | system | B:policy 'rejects <from> -> <to>' (USER_TRANSITIONS); missing: other machines not tested from their tables | partial |
| R7-04 | Database constraints enforce allowed states | M1 | none | n/a | system | none yet | todo |
| R7-05 | Transactions wrap each transition | M1 | none | n/a | system | none yet | todo |
| R7-06 | Version checks guard each transition (optimistic locking) | M1 | none | n/a | system | B:issues 'walks the states and refuses every illegal edge'; B:extraction 'edits, verifies, excludes and reopens with version and state checks'; B:stories 'refuses a stale version...'; missing: file and run commands | partial |
| R7-07 | Diagrams and documentation generated from the same transition definitions | M1 | none | n/a | system | none yet | todo |
| R7-08 | Each transition specifies source, command, permission, guard, destination, audit, side effects, retry and recovery | M1 | none | n/a | policy | none yet | todo |
| R7-09 | Illegal transitions are rejected consistently across UI and automation | M1 | none | n/a | policy | B:stories 'allows only the legal commands from <state>'; B:issues 'walks the states and refuses every illegal edge'; missing: worker-side transitions | partial |
| R7-10 | UI and automation consume the same transition contracts | M1 | none | n/a | system | none yet | todo |
| R7-11 | Source machine main path: uploading to quarantined to validated to ready | M2 | none | 3/04 Upload 2 pages failed; States 20 Upload running | Production operator | B:issues 'resumes...'; W:jobs 'success_previews_come_before_text'. Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-12 | Source machine outcomes: needs export, rejected, interrupted, replaced, archived as explicit states | M4 | none | 5/21 Upload stopped | Production operator | B:issues 'rejects bytes...', 'keeps the old file public...'. Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-13 | Source machine illegal edges are tested exhaustively | M2 | none | n/a | system | B:issues 'cancels and retries only from the right states'. Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-14 | Import run main path: queued, preflight, extract, layout, assemble, reconcile, review ready, completed | M4 | none | 3/01 Queue | Production operator | W:jobs 'import_reads_every_page...'. Preflight is explicit during Quark handoff. Per-page extraction/layout and run assembly/reconciliation are worker steps. | partial |
| R7-15 | Import run branches: pause and resume | M4 | none | 5/20 Upload running | Production operator | Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-16 | Import run branches: partial success | M4 | none | 3/04 Upload 2 pages failed | Production operator | W:jobs 'a_failed_page_gives_a_partial_run_and_a_retry_completes_it' | done |
| R7-17 | Import run branches: retryable failure | M4 | none | 3/04 Upload 2 pages failed | Production operator | W:jobs 'storage_failure_retries_then_dies', 'a_failed_page...retry completes it' | done |
| R7-18 | Import run branches: blocked | M4 | none | 3/09 Conflict | Production operator | Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-19 | Import run branches: cancel and terminal failure | M4 | none | 5/21 Upload stopped | Production operator | B:extraction 'cancels an open run...', 'closes pages and runs whose jobs died' (FAILED) | done |
| R7-20 | Import page tasks have independent checkpoints | M4 | none | n/a | system | W:jobs 'a_failed_page_gives_a_partial_run...'; B:extraction 'retries only the failed pages' | done |
| R7-21 | Import run illegal edges are tested exhaustively | M4 | none | n/a | system | B:extraction 'cancels an open run...'. Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-22 | Candidate machine: detected, needs review, verified, linked or draft created | M4 | none | 3/06 Import two-page story | Desk editor | B:extraction 'edits, verifies, excludes and reopens with version and state checks'; B:extraction 'makes drafts once, from verified stories only, and publishes nothing'. Explicit, permission-checked link to a verified existing story preserves page citations | partial |
| R7-23 | Candidate machine: split, merged, excluded and superseded keep lineage | M4 | none | 3/10 Revisions | Desk editor | B:extraction 'splits and merges, keeping the originals'; missing: superseded | partial |
| R7-24 | Candidate machine: reopen requires a reason | M4 | none | 3/09 Conflict | Desk editor | B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: refusal of a reopen without a reason | partial |
| R7-25 | Candidate machine illegal edges are tested exhaustively | M4 | none | n/a | system | B:extraction 'edits, verifies, excludes and reopens with version and state checks'. Source quarantine, interrupt/resume and archive. Run pause/resume, blocked and manual handoff. B:intake enumerates transition edges. | partial |
| R7-26 | Story or issue revision: draft, in review, changes requested, approved, scheduled, released | M2 | none | 3/10 Revisions | Desk editor; Publisher | B:stories 'allows only the legal commands from <state>'; missing: issues use approval and publication, not these states | partial |
| R7-27 | Story or issue revision: cancel schedule returns to approved | M3 | none | 3/08 Schedule | Publisher | B:stories 'allows only the legal commands from <state>'; 'releases at the set time...unless unscheduled'; missing: asserting the state returns to APPROVED | partial |
| R7-28 | Story or issue revision: a new change supersedes stale approvals | M3 | none | 3/09 Conflict | Publisher | B:issues 'voids approval when the dates, the cover or the file change'; B:stories 'keeps the public copy unchanged...' (SUPERSEDED) | done |
| R7-29 | Story or issue revision: rejected revisions are tracked separately | M3 | none | 3/10 Revisions | Reviewer | B:stories 'allows only the legal commands from REJECTED'; missing: tracking of rejected revisions | partial |
| R7-30 | Story or issue revision illegal edges are tested exhaustively | M3 | none | n/a | system | B:stories 'allows only the legal commands from <state>' | done |
| R7-31 | Live publication: unreleased to live | M2 | none | 3/08 Schedule | Publisher | B:issues 'walks the states and refuses every illegal edge' | done |
| R7-32 | Live publication: live to withdrawn | M2 | none | 3/09 Conflict | Publisher | B:issues 'walks the states and refuses every illegal edge' | done |
| R7-33 | Live publication: live to retracted | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R7-34 | Live publication: restore through a checked release | M2 | none | 5/12 Recovery | Publisher | B:issues 'walks the states and refuses every illegal edge' (release blocked until approved again) | done |
| R7-35 | Archived issues stay public unless explicitly withdrawn | M2 | none | 3/06 Import two-page story; 1/06 Archive | policy | none yet | todo |
| R7-36 | Live publication illegal edges are tested exhaustively | M2 | none | n/a | system | B:issues 'walks the states and refuses every illegal edge'; B:stories 'withdraws only a live story...'; missing: retraction | partial |
| R7-37 | Suggestion: open to accepted, rejected or obsolete | M3 | none | 3/10 Revisions | Reviewer; Desk editor | none yet | todo |
| R7-38 | Suggestion applies only to its matching base revision | M3 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R7-39 | Suggestion on a changed base is rebased or flagged as a conflict | M3 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R7-40 | Suggestion illegal edges are tested exhaustively | M3 | none | n/a | system | none yet | todo |
| R7-41 | Submission: received, screening, assigned, verifying, converted or resolved | M5 | none | 1/13 Submit news; 5/14 Submit sent | Desk editor | none yet | todo |
| R7-42 | Submission branches: request details, duplicate, spam, rejected, reopened, withdrawn | M5 | none | 1/13 Submit news; 5/13 Submit errors | Desk editor | none yet | todo |
| R7-43 | Submission illegal edges are tested exhaustively | M5 | none | n/a | system | none yet | todo |
| R7-44 | Campaign: enquiry, quoted, booked, creative review, approved, active, expired | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R7-45 | Campaign branches: pause, resume, cancel, renew | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R7-46 | Campaign payment status tracked independently of campaign state | M5 | none | 1/15 Advertise | Sales | none yet | todo |
| R7-47 | Campaign illegal edges are tested exhaustively | M5 | none | n/a | system | none yet | todo |
| R7-48 | Event draft: published, completed, postponed or cancelled | M5 | none | gap | Admin (Events) | none yet | todo |
| R7-49 | Event entry: pending, accepted, waitlisted or declined, attended or withdrawn | M5 | none | gap | Admin (Events) | none yet | todo |
| R7-50 | Event: recheck guardian consent before public results | M5 | none | gap | Admin (Events) | none yet | todo |
| R7-51 | Event / entry illegal edges are tested exhaustively | M5 | none | n/a | system | none yet | todo |
| R7-52 | User: invited, active, suspended, deactivated | M1 | none | 3/11 People and permissions | ADMIN | B:policy 'user lifecycle' | done |
| R7-53 | User: restoring access requires a fresh session | M1 | none | 3/11 People and permissions | ADMIN | B:policy 'suspension revokes sessions and restoring needs a fresh login' | done |
| R7-54 | User illegal edges are tested exhaustively | M1 | none | n/a | system | B:policy 'rejects <from> -> <to>' (every illegal pair) | done |
| R7-55 | Invariant: live revision pointer separate from working revision | M1 | none | n/a | system | B:stories 'keeps the public copy unchanged until a correction is released' | done |
| R7-56 | Invariant: public reads use only the live revision | M2 | none | 1/04 Article page 1 story | system | B:stories 'keeps the public copy unchanged until a correction is released' | done |
| R7-57 | Invariant: a change after approval creates a new revision | M2 | none | 3/09 Conflict | system | B:stories 'keeps the public copy unchanged...'; missing: change after APPROVED but before release | partial |
| R7-58 | Invariant: a change after approval invalidates pending release of the changed material only | M2 | none | 3/09 Conflict | system | B:issues 'voids approval when the dates, the cover or the file change' | done |
| R7-59 | Invariant: a change after approval marks derivatives stale | M2 | none | 3/09 Conflict | system | none yet | todo |
| R7-60 | Invariant: editing a published article never changes public copy until a new release | M2 | none | 3/10 Revisions | system | B:stories 'keeps the public copy unchanged until a correction is released' | done |
| R7-61 | Invariant: approvals bind to exact content, asset and channel payload hashes | M2 | none | 3/08 Schedule | system | B:stories 'refuses a stale version...' (content hash); B:issues 'walks the states and refuses every illegal edge' (file hash); missing: channel payload hashes | partial |
| R7-62 | Invariant: review comments alone never invalidate an approval | M2 | none | 3/10 Revisions | system | none yet | todo |
| R7-63 | Invariant: default issue window is the 13th 00:00 Asia/Kolkata to the next 13th 00:00 exclusive (covers the 12th in full) | M2 | `backend/prisma/schema.prisma (Edition.startDate/endDate only)` | 3/08 Schedule | system | F:issues '13th to 12th window, end exclusive, IST'; B:issues 'handles December to January...' | done |
| R7-64 | Invariant: issue dates, label, special editions and overrides are configurable | M2 | none | 3/08 Schedule | ADMIN | B:issues 'refuses overlapping regular issues...' (special, custom dates); missing: label and override settings | partial |
| R7-65 | Invariant: store precise UTC instants plus the editorial timezone | M2 | `backend/prisma/schema.prisma (DateTime, no timezone field)` | n/a | system | B:issues 'handles December to January...' (UTC instants); missing: stored editorial timezone | partial |
| R7-66 | Invariant: never guess the issue month from upload time | M2 | none | 3/09 Conflict | system | none yet | todo |
| R7-67 | Invariant: never silently resolve conflicting current editions | M2 | none | 3/09 Conflict | system | B:issues 'refuses overlapping regular issues, but not adjacent or special ones' | done |
| R7-68 | Test December and January issue rollover | M2 | none | n/a | system | B:issues 'handles December to January and the 13th at midnight in India' | done |
| R7-69 | Test leap-year issue dates | M2 | none | n/a | system | none yet | todo |
| R7-70 | Test missing issues | M2 | none | n/a | system | B:issues 'handles December to January...' (isLate); missing: a gap month; an upload after its period | partial |
| R7-71 | Test late uploads | M2 | none | n/a | system | B:issues 'handles December to January...' (isLate); missing: a gap month; an upload after its period | partial |
| R7-72 | Release options: PDF only, selected articles only, or combined | M2 | none | 3/08 Schedule | Publisher | B:issues 'walks the states and refuses every illegal edge'; B:stories 'allows only the legal commands from <state>'; missing: a combined release | partial |
| R7-73 | A PDF can expose unapproved, private or withdrawn material even when an article is hidden, so PDF release is gated separately | M2 | none | 3/09 Conflict | system | B:issues 'allows each command by role and refuses the rest' (clearedWholeFile sent); missing: refusal when clearance is withheld; separate clearance per derivative | partial |
| R7-74 | Whole-file clearance is required separately for PDF, previews, searchable page text and downloads | M2 | none | 3/08 Schedule | Publisher | B:issues 'allows each command by role and refuses the rest' (clearedWholeFile sent); missing: refusal when clearance is withheld; separate clearance per derivative | partial |
| R7-75 | Publish only cleared derivatives | M2 | none | n/a | system | B:issues 'shows nothing of an unreleased or withdrawn issue on any route' | done |
| R7-76 | A story can be public before its issue while its private source links stay inaccessible | M2 | none | 1/03 Article two print pages | system | B:stories 'links to printed pages only while that issue and file are live' | done |
| R7-77 | A correction or takedown shows affected PDF pages, clips, search results and caches | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R7-78 | A correction or takedown emits a change event for future distribution | M3 | none | n/a | system | none yet | todo |
| R7-79 | Allow immediate blocking and a corrected replacement | M3 | none | 3/09 Conflict | Publisher | B:issues 'walks the states and refuses every illegal edge'; 'keeps the old file public until a correction...'; missing: admin or reader screen has no automated test | partial |
| R7-80 | External copies may need manual follow-up, shown to the publisher | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R7-81 | Preview batch impact before approval | M2 | none | 3/08 Schedule | Publisher | none yet | todo |
| R7-82 | Approval binds to the exact selected IDs and revisions | M2 | none | 3/08 Schedule | Publisher | B:stories 'refuses a stale version...' (revision and hash); missing: a selected batch | partial |
| R7-83 | Combined release commits atomically in one transaction or publishes nothing | M2 | none | 3/08 Schedule | system | none yet | todo |
| R7-84 | Independent bulk actions report per-item results | M2 | none | 3/01 Queue | Publisher | none yet | todo |
| R7-85 | Idempotency keys on release and publish commands | M2 | none | n/a | system | B:issues 'releases once, however many times it is asked'; B:stories 'releases once...' | done |
| R7-86 | Optimistic locking on release and publish commands | M2 | none | 3/09 Conflict | system | B:stories 'refuses a stale version...'; missing: publish commands check state and hash, not all a version | partial |
| R7-87 | Durable queue leases with heartbeats and checkpoints | M2 | none | 3/01 Queue | system | B:jobs 'lets only the lease owner heartbeat...'; W:jobs 'heartbeat_extends_the_lease...', 'rerun_is_idempotent' | done |
| R7-88 | Transactional outbox for change events | M2 | none | n/a | system | B:bugs 'updates allowed fields...writes audit and outbox rows'; missing: rollback with the transaction; a consumer | partial |
| R7-89 | Backoff on retries | M2 | none | n/a | system | B:jobs 'backs off 30 s x 2^attempts and ends DEAD' | done |
| R7-90 | Dead-letter recovery | M2 | none | 3/12 Recovery | ADMIN | B:issues 'rejects a file whose preparation job died, and lets it be retried'; B:extraction 'closes pages and runs whose jobs died' | done |
| R7-91 | Deduplicated consumers | M2 | none | n/a | system | B:jobs 're-queues by dedupeKey, but never steals a running job'; missing: outbox consumers | partial |
| R7-92 | Scheduler catch-up revalidates rights, consent, conflicts and freshness | M2 | none | 3/08 Schedule | system | B:stories 'checks permission, text and blockers again...'; missing: consent | partial |
| R7-93 | Double clicks, stale retries and duplicate releases are prevented | M2 | none | 3/08 Schedule | system | B:issues 'releases once...'; B:stories 'refuses a stale version and releases once...' | done |
| R7-94 | Indexing failure never exposes withdrawn content | M2 | none | 1/05 Search | system | none yet | todo |
| R7-95 | Distinguish publishing, unlisting, withdrawal, retraction, archival and trash | M3 | none | 3/09 Conflict | Publisher | B:stories 'allows each command by role and refuses the rest' (publish, withdraw); missing: unlisting, retraction, archival, trash | partial |
| R7-96 | Explain reader visibility for each of publishing, unlisting, withdrawal, retraction, archival and trash | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R7-97 | Keep correction notices and dates where editorially appropriate | M3 | none | 1/14 Correction | Publisher | B:stories 'keeps the public copy unchanged...' (correctionNote); missing: dates on screen | partial |
| R7-98 | Emergency takedown does not wait for slow processing | M2 | none | 3/09 Conflict | Publisher | B:search 'is live at once after publishing and empty at once after withdrawal'; missing: cached copies (max-age 60 s) | partial |

## R8. Section 8: additional newsroom intake

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R8-01 | Prepare web stories from written submissions | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R8-02 | Prepare web stories from voice notes | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R8-03 | Prepare web stories from photos | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R8-04 | Prepare web stories from short event clips | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R8-05 | Optional transcription with time references | M5 | none | gap | Desk editor | none yet | todo |
| R8-06 | Source-bound draft writing (drafts cite their source) | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-07 | Missing-detail questions to the submitter | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R8-08 | Hindi copy editing suggestions | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-09 | Headline alternatives | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-10 | English summaries | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-11 | SEO suggestions | M5 | none | gap | Desk editor | none yet | todo |
| R8-12 | Category suggestions | M5 | none | gap | Desk editor | none yet | todo |
| R8-13 | Transcription and model output are treated as unverified drafts | M5 | none | n/a | policy | none yet | todo |
| R8-14 | Private contact information stays outside generated copy | M5 | none | n/a | policy | none yet | todo |
| R8-15 | Editor can correct names | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-16 | Editor can assign reviews | M5 | none | 3/01 Queue | Desk editor | none yet | todo |
| R8-17 | Editor can compare changes | M5 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R8-18 | Editor can finish every intake task manually with generation disabled | M5 | none | 3/02 Quick article | Desk editor | none yet | todo |
| R8-19 | Intake reuses CMS permissions, source references and the story revision workflow | M5 | none | n/a | policy | none yet | todo |

## R9. Section 9: engineering and operations

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R9-01 | Evolve Prisma additively; no destructive change | M1 | `backend/prisma/migrations/ (7 additive migrations)` | n/a | system | `npm run rehearse` (backend); missing: review of future migrations | partial |
| R9-02 | Preserve IDs | M1 | `backend/prisma/schema.prisma (autoincrement Int ids)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-03 | Preserve slugs | M1 | `backend/prisma/schema.prisma (slug unique)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-04 | Preserve redirects | M1 | none | n/a | system | none yet | todo |
| R9-05 | Preserve author | M1 | `backend/prisma/schema.prisma (Article.author)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-06 | Preserve score | M1 | `backend/prisma/schema.prisma (Article.score)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-07 | Preserve highlights | M1 | `backend/prisma/schema.prisma (Article.isHighlighted)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-08 | Preserve standalone stories | M1 | `backend/prisma/schema.prisma (Article.standalone)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-09 | Preserve issue dates | M1 | `backend/prisma/schema.prisma (Edition.startDate/endDate)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-10 | Preserve historic directory releases | M1 | `backend/prisma/schema.prisma (DirectoryRelease)` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-11 | Preserve existing joins (region, community, category) | M1 | `backend/prisma/schema.prisma` | n/a | system | `npm run rehearse` (backend) (counts, ids, slugs, checksum of every legacy column) | done |
| R9-12 | Backfill revisions and ordered source references from pdfPageNumber where known | M1 | `backend/prisma/schema.prisma (Article.pdfPageNumber)` | n/a | system | `npm run rehearse` (backend) (one revision per article); missing: ordered source references from pdfPageNumber | partial |
| R9-13 | Keep unknowns explicit in the migration (no guessed values) | M1 | none | n/a | system | none yet | todo |
| R9-14 | Verify legacy visibility rules before preserving previously public content | M1 | none | n/a | system | `npm run rehearse` (backend) (publication follows the old flags); missing: review of what was public | partial |
| R9-15 | Reconcile legacy public object URLs | M1 | `backend/src/lib/s3.ts`; `frontend/src/lib/site-data.ts (verify)` | n/a | system | none yet | todo |
| R9-16 | Prevent draft leakage at the origin (API and static files) | M1 | `backend/src/controllers/articlesController.ts`; `frontend/public/data/articles.json (verify)` | n/a | system | B:stories 'shows nothing of a draft or withdrawn story on any route'; B:issues; missing: static files and sitemap | partial |
| R9-17 | Inventory existing tokens and authentication flows | M1 | `backend/src/routes/auth.ts`; `backend/src/middleware/auth.ts` | n/a | n/a (process) | none yet | todo |
| R9-18 | Remove production access to demo seeds | M1 | `backend/scripts/seed-dummy-admin.ts` | n/a | n/a (process) | B:bugs 'is refused in production and against a remote database'; missing: other seeds | partial |
| R9-19 | Never reset a real database | M1 | none | n/a | n/a (process) | B:guard 'local environment guard'; missing: protects local tooling only | partial |
| R9-20 | Migration pattern: expand, backfill, verify, switch reads, retire obsolete fields later | M1 | none | n/a | system | none yet | todo |
| R9-21 | Migration dry run | M1 | none | n/a | system | `npm run rehearse` (backend) (disposable databases); missing: dry run against a copy of real data | partial |
| R9-22 | Migration counts report | M1 | none | n/a | system | `npm run rehearse` (backend) | done |
| R9-23 | Migration orphan report | M1 | none | n/a | system | none yet | todo |
| R9-24 | Migration content checksums | M1 | none | n/a | system | `npm run rehearse` (backend) | done |
| R9-25 | Migration mapping is reversible | M1 | none | n/a | system | none yet | todo |
| R9-26 | Migration backup before apply | M1 | none | n/a | system | none yet | todo |
| R9-27 | Migration restore rehearsal | M1 | none | n/a | system | none yet | todo |
| R9-28 | Migration rollback path | M1 | none | n/a | system | none yet | todo |
| R9-29 | Keep legacy routes working or provide explicit redirects, including shared deep links | M1 | `backend/src/routes/ (legacy /api paths)` | n/a | system | none yet | todo |
| R9-30 | Test the migration twice against a disposable populated database | M1 | none | n/a | system | `npm run rehearse` (backend) (runs twice) | done |
| R9-31 | Centralize schemas, validation, stable error codes, policy checks and domain commands | M1 | `backend/src/middleware/errorHandler.ts (partial)` | n/a | system | none yet | todo |
| R9-32 | Generate a typed API client | M1 | none | n/a | system | none yet | todo |
| R9-33 | Generate API docs | M1 | none | n/a | system | none yet | todo |
| R9-34 | Use structured rich text and sanitized HTML | M1 | none | n/a | system | B:stories 'strips scripts from the body...'; F:sanitize | done |
| R9-35 | Return actionable validation errors | M1 | `backend/src/middleware/errorHandler.ts` | n/a | system | B:foundations 'uses the documented error shape'; B:stories 'changes nothing when publish-now is blocked'; missing: every validation message | partial |
| R9-36 | Return actionable permission errors | M1 | none | n/a | system | B:policy 'presets'; missing: route messages | partial |
| R9-37 | Return actionable conflict errors | M1 | none | 3/09 Conflict | system | B:stories 'refuses a stale version...'; B:issues 'answers 409 to a stale version' (current version returned) | done |
| R9-38 | Return actionable retry errors | M1 | none | States 10 Paper load failure | system | none yet | todo |
| R9-39 | Save unsent work on network interruption | M1 | none | 5/17 Article offline | all roles | none yet | todo |
| R9-40 | Do not keep sensitive data on shared devices (unsent work) | M1 | none | 5/17 Article offline | all roles | none yet | todo |
| R9-41 | Loading state for every flow | M5 | none | 5/09 Paper loading | all roles | none yet | todo |
| R9-42 | Empty state for every flow | M5 | none | 5/07 Archive empty | all roles | none yet | todo |
| R9-43 | Offline state for every flow | M5 | none | 5/17 Article offline | all roles | none yet | todo |
| R9-44 | Partial-success state for every flow | M5 | none | 5/10 Paper load failure | all roles | none yet | todo |
| R9-45 | Forbidden state for every flow | M5 | none | 5/23 People no access | all roles | none yet | todo |
| R9-46 | Expired session state for every flow | M5 | none | 5/23 People no access | all roles | none yet | todo |
| R9-47 | Stale data state for every flow | M5 | none | 3/09 Conflict | all roles | none yet | todo |
| R9-48 | Success state for every flow | M5 | none | 5/14 Submit sent | all roles | none yet | todo |
| R9-49 | Recovery state for every flow | M5 | none | 3/12 Recovery | all roles | none yet | todo |
| R9-50 | Use the Hindi label “नाम जाँचें” | M5 | none | n/a | all roles | none yet | todo |
| R9-51 | Use the Hindi label “बदलाव देखें” | M5 | none | 3/10 Revisions | all roles | none yet | todo |
| R9-52 | Use the Hindi label “अभी प्रकाशित करें” | M5 | none | 3/08 Schedule | Publisher | none yet | todo |
| R9-53 | Use the Hindi label “दोबारा कोशिश करें” | M5 | none | 5/10 Paper load failure | all roles | none yet | todo |
| R9-54 | Secure session handling | M4 | `backend/src/routes/auth.ts`; `backend/src/middleware/auth.ts (verify token handling)` | n/a | system | B:auth 'sessions' | done |
| R9-55 | CSRF protection where applicable | M5 | none | n/a | system | B:auth 'needs a CSRF token for cookie-authenticated writes' | done |
| R9-56 | Constrained CORS | M5 | `backend/src/index.ts (cors config`; `verify)` | n/a | system | none yet | todo |
| R9-57 | Rate limits | M5 | none | n/a | system | B:auth 'rate limits repeated failed logins for an account'; missing: other routes | partial |
| R9-58 | Output encoding | M5 | none | n/a | system | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' (escaped text); missing: other outputs | partial |
| R9-59 | Private storage for source and print files | M4 | `backend/src/lib/s3.ts (verify bucket privacy)` | n/a | system | B:issues 'allows each command by role and refuses the rest'; 'can be previewed by staff...'; missing: bucket policy | partial |
| R9-60 | Short-lived authorized preview URLs | M4 | none | n/a | system | none yet | todo |
| R9-61 | Restrict uploaded file execution | M4 | none | n/a | system | B:stories 're-encodes pictures and refuses anything else'; missing: other file types | partial |
| R9-62 | Restrict outgoing resource fetches | M4 | none | n/a | system | none yet | todo |
| R9-63 | Separate public and private caches | M5 | none | n/a | system | B:issues 'serves a live issue...' (public), 'shows nothing of an unreleased...' (private, no-store) | done |
| R9-64 | Protected backups | M6 | none | 3/12 Recovery | system | none yet | todo |
| R9-65 | Redacted logs | M5 | none | n/a | system | B:foundations 'stores only directory PDFs...' (no file name logged); missing: log sweep | partial |
| R9-66 | Minimize data kept for minors | M5 | none | n/a | system | none yet | todo |
| R9-67 | Minimize data kept for submitters | M5 | none | n/a | system | none yet | todo |
| R9-68 | Minimize data kept for directory contacts | M5 | none | n/a | system | none yet | todo |
| R9-69 | Record consent purpose, evidence, expiry and revocation | M5 | none | n/a | system | none yet | todo |
| R9-70 | Never expose private files, unpublished attachments, internal notes or registration details through metadata, indexes or social cards | M5 | none | n/a | policy | B:issues 'serves a live issue with ranges and safe public fields', 'says nothing about a hidden issue through its articles'; missing: feeds, sitemap, notes | partial |
| R9-71 | Public pages are server-rendered | M2 | `frontend/src/app/articles/[slug]/page.tsx`; `frontend/src/app/digital-paper/[slug]/page.tsx (verify SSR)` | 1/04 Article page 1 story | system | none yet | todo |
| R9-72 | Public pages have linkable URLs | M2 | `frontend/src/app/articles/[slug]/page.tsx` | n/a | system | none yet | todo |
| R9-73 | Canonical URLs on public pages | M2 | none | n/a | system | none yet | todo |
| R9-74 | Correct language metadata (Hindi) | M2 | `frontend/src/app/layout.tsx (verify lang attribute)` | n/a | system | none yet | todo |
| R9-75 | Structured NewsArticle data when accurate | M2 | none | n/a | system | none yet | todo |
| R9-76 | Structured Event data when accurate | M2 | none | n/a | system | none yet | todo |
| R9-77 | Open Graph previews | M2 | none | 1/04 Article page 1 story | system | none yet | todo |
| R9-78 | Generated sitemaps | M2 | `frontend/public/sitemap.xml (static file`; `verify generation)` | n/a | system | none yet | todo |
| R9-79 | RSS feed | M2 | none | n/a | system | none yet | todo |
| R9-80 | Private previews are noindex | M2 | none | n/a | system | none yet | todo |
| R9-81 | Optimize Hindi web fonts | M2 | none | 7/02 Type | system | none yet | todo |
| R9-82 | Responsive images | M2 | none | n/a | system | none yet | todo |
| R9-83 | Lazy-load PDF and video | M2 | none | 1/07 Paper reader | system | none yet | todo |
| R9-84 | WCAG 2.2 AA target met | M6 | none | n/a | system | none yet | todo |
| R9-85 | Visible focus on all controls | M6 | none | n/a | system | none yet | todo |
| R9-86 | Full keyboard access | M6 | none | n/a | system | none yet | todo |
| R9-87 | Screen-reader labels on all controls | M6 | none | n/a | system | none yet | todo |
| R9-88 | Reduced-motion support | M6 | none | n/a | system | none yet | todo |
| R9-89 | Usable at 200% zoom | M6 | none | 6/05 Text Sizer | system | none yet | todo |
| R9-90 | Usable touch control sizes | M6 | none | 6/02 Buttons | system | none yet | todo |
| R9-91 | Performance measured on a throttled mobile connection | M6 | none | n/a | system | none yet | todo |
| R9-92 | Lab results and real-traffic data reported separately | M6 | none | n/a | system | none yet | todo |
| R9-93 | Reproducible local startup | M1 | none | n/a | n/a (process) | none yet | todo |
| R9-94 | Environment template without secrets | M1 | `backend/.env.example (verify)`; `frontend/src/app/.env.example (verify)` | n/a | n/a (process) | none yet | todo |
| R9-95 | Migrations run from a clean checkout | M1 | `backend/prisma/migrations/` | n/a | n/a (process) | `npm run rehearse` (backend); backend and worker test setup apply migrations to empty databases; missing: a run from a clean checkout | partial |
| R9-96 | Realistic synthetic Hindi seed content (no real personal data) | M1 | `backend/scripts/seed-categories.ts` | n/a | n/a (process) | none yet | todo |
| R9-97 | Isolated storage for local runs | M1 | none | n/a | n/a (process) | B:guard 'local environment guard'; missing: separate buckets per environment not tested | partial |
| R9-98 | Extraction worker runs as a separate process | M4 | none | n/a | system | W:jobs 'sigterm_hands_the_job_back' | done |
| R9-99 | Test clock injectable for time-based logic | M1 | none | n/a | system | B:jobs, B:auth 'refuses an expired session' (clock) | done |
| R9-100 | Simulated optional provider credentials | M4 | none | n/a | system | none yet | todo |
| R9-101 | One-command checks (./check.sh) | M1 | none | n/a | n/a (process) | `./check.sh frontend` (passed, in a copy of frontend/); missing: backend and worker targets were run as their commands, not through the script | partial |
| R9-102 | Continuous integration configuration | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-103 | API examples documented | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-104 | Queue inspection tool | M5 | none | 3/01 Queue | ADMIN | none yet | todo |
| R9-105 | Import replay tool | M5 | none | 3/12 Recovery | ADMIN | none yet | todo |
| R9-106 | Structured logs | M1 | none | n/a | system | none yet | todo |
| R9-107 | Monitoring for missed publication | M6 | none | n/a | system | none yet | todo |
| R9-108 | Monitoring for stale jobs | M6 | none | n/a | system | none yet | todo |
| R9-109 | Retention settings documented and configurable | M6 | none | n/a | ADMIN | none yet | todo |
| R9-110 | Backup and restore runbook | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-111 | Rollback runbook | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-112 | Hosting assumptions documented | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-113 | Monthly cost drivers documented (storage, bandwidth, PDF previews, OCR, document processing, model usage, database) | M6 | none | n/a | n/a (process) | none yet | todo |
| R9-114 | Commercial hosting terms verified before recommending production deployment | M6 | none | n/a | n/a (process) | none yet | todo |

## R10. Section 10: stable interface for Sutradhaar (read-only feed and CMS commands)

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R10-01 | Document authenticated CMS commands | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-02 | Versioned request and response examples for private assets | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-03 | Versioned request and response examples for import status | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-04 | Versioned request and response examples for issue metadata | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-05 | Versioned request and response examples for article revisions | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-06 | Versioned request and response examples for page references | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-07 | Versioned request and response examples for suggestions | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-08 | Versioned request and response examples for publication status | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-09 | Stable IDs in the interface | M6 | `backend/prisma/schema.prisma (numeric ids`; `no public stable ID)` | n/a | system | none yet | todo |
| R10-10 | Idempotency keys on interface commands | M6 | none | n/a | system | B:bugs 'replays an idempotency key instead of writing twice'; B:issues 'releases once...'; missing: all interface commands | partial |
| R10-11 | Optimistic concurrency on interface commands | M6 | none | n/a | system | B:extraction 'edits, verifies, excludes and reopens with version and state checks'; B:issues 'answers 409 to a stale version'; missing: all interface commands | partial |
| R10-12 | Explicit permissions on each interface command | M6 | none | n/a | policy | B:issues 'allows each command by role and refuses the rest'; B:stories 'allows each command by role and refuses the rest'; missing: all interface commands | partial |
| R10-13 | Read-only distribution feed of approved live article and issue revisions | M6 | none | n/a | Website job | none yet | todo |
| R10-14 | Feed includes canonical links | M6 | none | n/a | Website job | none yet | todo |
| R10-15 | Feed includes approved media | M6 | none | n/a | Website job | none yet | todo |
| R10-16 | Feed includes summaries and classifications | M6 | none | n/a | Website job | none yet | todo |
| R10-17 | Feed includes timestamps | M6 | none | n/a | Website job | none yet | todo |
| R10-18 | Feed includes rights | M6 | none | n/a | Website job | none yet | todo |
| R10-19 | Feed includes correction and withdrawal status | M6 | none | n/a | Website job | none yet | todo |
| R10-20 | Feed uses cursor pagination | M6 | none | n/a | Website job | none yet | todo |
| R10-21 | Durable, replayable change feed for publish, update, withdraw and rights-revocation events | M6 | none | n/a | Website job | none yet | todo |
| R10-22 | Feed excludes private source files, drafts and sensitive data | M6 | none | n/a | policy | none yet | todo |
| R10-23 | Contract documented and tested | M6 | none | n/a | n/a (process) | none yet | todo |
| R10-24 | Public and editorial operations are independently deployable | M6 | none | n/a | n/a (process) | none yet | todo |

## R11. Section 11: implementation order, acceptance scenarios and deliverables

| ID | Requirement | M | Existing code | Design frame | Permission | Test | Status |
|---|---|---|---|---|---|---|---|
| R11-01 | Build step 1: baseline, design mapping, migration rehearsal, policy engine, shared components and secure media | M1 | none | n/a | n/a (process) | none yet | todo |
| R11-02 | Build step 2: upload to approved PDF, archive, reader, standalone story, search, share and withdrawal, end to end | M2 | none | 3/04 Upload 2 pages failed | ADMIN | none yet | todo |
| R11-03 | Build step 3: manual article management, page links, review, scheduling and corrections | M3 | none | 3/01 Queue | Desk editor | none yet | todo |
| R11-04 | Build step 4: Quark/PDF pipeline, source inspection, OCR, layout, proof desk, reconciliation and selected draft release, verified with real processing | M4 | none | 3/06 Import two-page story | Production operator | none yet | todo |
| R11-05 | Build step 5: all remaining public and admin modules, permission checks, analytics, guided Hindi workflows and design comparison | M5 | none | n/a | ADMIN | none yet | todo |
| R11-06 | Build step 6: migration, accessibility, performance, security, recovery and the read-only distribution contract exercised | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-07 | Build and verify in this order; continue beyond the first milestone; keep public and admin integrated throughout | M1 | none | n/a | n/a (process) | none yet | todo |
| R11-08 | Acceptance A1: seed a reproducible three-page Hindi newspaper (two adjacent stories on page 1, one continuing on page 3, caption, repeated masthead, ad, one scanned story on page 2) | M4 | none | 3/06 Import two-page story | Production operator | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-09 | A1 assertion: exactly three distinct stories | M4 | none | 3/06 Import two-page story | Production operator | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-10 | A1 assertion: correct story order and caption | M4 | none | 3/06 Import two-page story | Production operator | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-11 | A1 assertion: no ad text inside any story | M4 | none | 3/05 Import ad beside news | Production operator | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-12 | A1 assertion: correct page links | M4 | none | 3/07 Import link web story | Production operator | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-13 | A1 runs real extraction (no filename lookup or mocked final result) | M4 | none | n/a | Website job | W:intake_layout three-page generated Hindi fixture, including real OCR; reviewer PDF/OCR run pending | partial |
| R11-14 | A1 fixture: legacy font failure | M4 | none | n/a | Website job | W:extract 'legacy_font_is_converted', 'unvalidated_legacy_font_goes_to_ocr' | done |
| R11-15 | A1 fixture: rotated page | M4 | none | n/a | Website job | W:extract 'rotated_page' | done |
| R11-16 | A1 fixture: mixed Hindi and English | M4 | none | n/a | Website job | W:extract 'mixed_hindi_english' | done |
| R11-17 | A1 fixture: ambiguous continuation | M4 | none | 3/09 Conflict | Website job | W:layout 'a_join_on_the_title_alone_is_flagged' | done |
| R11-18 | A1 fixture: corrupt input | M4 | none | 5/21 Upload stopped | Website job | W:preflight 'bad_bytes'; W:jobs 'bad_file_is_rejected...' | done |
| R11-19 | A1 fixture: QXP without a converter (NEEDS_EXPORT) | M4 | none | 5/21 Upload stopped | Website job | W:jobs checks Quark waits without conversion, export reuses ID, and expired lease resumes without re-reading a completed page | partial |
| R11-20 | Acceptance A2: simulate a worker crash and resume without lost work | M4 | none | 5/20 Upload running | system | W:jobs 'expired_lease_is_reclaimed_or_reaped', 'lost_lease_writes_nothing_more', 'sigterm_hands_the_job_back'. W:jobs checks Quark waits without conversion, export reuses ID, and expired lease resumes without re-reading a completed page | partial |
| R11-21 | Acceptance A2: duplicate upload is detected | M4 | none | 3/09 Conflict | system | B:issues 'refuses non-PDF names and bytes, and a second copy of the same file' | done |
| R11-22 | Acceptance A2: repeated approval is idempotent | M4 | none | 3/08 Schedule | system | B:issues 'releases once...'; B:extraction 'makes drafts once, from verified stories only, and publishes nothing'. B:issues approval replay produces one audit entry and binds the derivative hash | partial |
| R11-23 | Acceptance A2: concurrent editor conflict is resolved explicitly | M4 | none | 3/09 Conflict | system | B:stories 'refuses a stale version...'; B:extraction 'edits, verifies, excludes and reopens with version and state checks' (409 with current version) | done |
| R11-24 | Acceptance A2: changed source is handled | M4 | none | 3/09 Conflict | system | B:issues 'keeps the old file public...'. Replacement uploads create a separate import. Prior manual edits are preserved. Cross-issue title matches flag a possible reprint. | partial |
| R11-25 | Acceptance A2: corrected re-import is handled | M4 | none | 3/09 Conflict | system | Replacement uploads create a separate import. Prior manual edits are preserved. Cross-issue title matches flag a possible reprint. | partial |
| R11-26 | Acceptance A2 verifies no lost manual edits | M4 | none | 3/10 Revisions | system | W:jobs 'a_failed_page...retry completes it' (edited title kept). Replacement uploads create a separate import. Prior manual edits are preserved. Cross-issue title matches flag a possible reprint. | partial |
| R11-27 | Acceptance A2 verifies no duplicate drafts | M4 | none | 3/09 Conflict | system | B:extraction 'makes drafts once, from verified stories only, and publishes nothing' | done |
| R11-28 | Acceptance A2 verifies no unintended releases | M4 | none | 3/08 Schedule | system | B:extraction 'makes drafts once, from verified stories only, and publishes nothing'; B:stories 'changes nothing when publish-now is blocked' | done |
| R11-29 | Acceptance A2 verifies no duplicate publication operations | M4 | none | 3/08 Schedule | system | B:issues 'releases once...'; B:stories 'releases once...' | done |
| R11-30 | Acceptance A3: voice intake with conflicting names and missing dates | M5 | none | 1/13 Submit news | Desk editor | none yet | todo |
| R11-31 | Acceptance A3: CMS publishing with Sutradhaar absent | M5 | none | 5/ States folder | ADMIN | none yet | todo |
| R11-32 | Acceptance A3: event replay leaks no unpublished or private material | M6 | none | n/a | Website job | none yet | todo |
| R11-33 | Acceptance A4: PDF-only issue | M2 | none | 3/08 Schedule | ADMIN | B:issues 'walks the states and refuses every illegal edge'; missing: end-to-end through the screens | partial |
| R11-34 | Acceptance A4: scanned issue | M4 | none | 3/06 Import two-page story | Production operator | W:extract 'scanned_page'; W:jobs 'image_only_page_is_read_by_ocr'; missing: a scanned issue end to end | partial |
| R11-35 | Acceptance A4: searchable issue | M4 | none | 1/05 Search | Production operator | W:jobs 'success_previews_come_before_text'; B:search; missing: a searchable issue end to end | partial |
| R11-36 | Acceptance A4: two manually linked articles sharing one page | M3 | none | 3/07 Import link web story | Desk editor | none yet | todo |
| R11-37 | Acceptance A4: replacing the PDF never points existing links silently to the wrong page | M3 | none | 3/09 Conflict | Publisher | B:stories 'links to printed pages only while that issue and file are live'; missing: replacing the file with linked stories | partial |
| R11-38 | Acceptance A5: duplicate upload | M2 | none | 3/09 Conflict | Production operator | B:issues 'refuses non-PDF names and bytes, and a second copy of the same file' | done |
| R11-39 | Acceptance A5: interrupted transfer | M2 | none | 5/21 Upload stopped | Production operator | B:issues 'resumes, accepts a resent part...' | done |
| R11-40 | Acceptance A5: simultaneous edits | M3 | none | 3/09 Conflict | Desk editor | B:stories 'refuses a stale version...'; B:extraction 'edits, verifies, excludes and reopens with version and state checks' (409 with current version) | done |
| R11-41 | Acceptance A5: scheduler restart | M3 | none | 3/08 Schedule | system | B:stories 'releases at the set time and not before'; missing: restarting the scheduler | partial |
| R11-42 | Acceptance A5: unchanged public version stays visible until a replacement is approved | M3 | none | 3/08 Schedule | Publisher | B:issues 'keeps the old file public until a correction is approved and released' | done |
| R11-43 | Acceptance A6: every role exercised against permitted and denied commands | M6 | none | 3/11 People and permissions | policy | B:policy 'presets' (every principal: one permitted, one denied) | done |
| R11-44 | Acceptance A6: guessed IDs are denied | M6 | none | n/a | policy | B:issues 'allows each command by role and refuses the rest'; B:auth 'lists and revokes only the user's own sessions'; B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: a sweep over all IDs and relations | partial |
| R11-45 | Acceptance A6: nested relations are checked | M6 | none | n/a | policy | B:issues 'allows each command by role and refuses the rest'; B:auth 'lists and revokes only the user's own sessions'; B:extraction 'edits, verifies, excludes and reopens with version and state checks'; missing: a sweep over all IDs and relations | partial |
| R11-46 | Acceptance A6: bulk requests with mixed scopes are checked per item | M6 | none | 3/01 Queue | policy | none yet | todo |
| R11-47 | Acceptance A6: private files are denied to non-authorized actors | M6 | none | n/a | policy | B:issues 'allows each command by role and refuses the rest'; 'can be previewed by staff...' | done |
| R11-48 | Acceptance A6: preview expiry is enforced | M6 | none | n/a | policy | none yet | todo |
| R11-49 | Acceptance A6: search results respect permissions | M6 | none | 1/05 Search | policy | B:search 'returns live stories...'; missing: staff search | partial |
| R11-50 | Acceptance A6: exports respect permissions | M6 | none | n/a | policy | none yet | todo |
| R11-51 | Acceptance A6: revoked grants take effect immediately | M6 | none | 3/11 People and permissions | policy | B:policy 'a revoked grant disappears from allowed actions on the next request' | done |
| R11-52 | Acceptance A6: background jobs respect permissions | M6 | none | n/a | policy | B:stories 'checks permission...again when the time comes'; missing: worker jobs | partial |
| R11-53 | Acceptance A6: last-admin races are blocked | M6 | none | 5/23 People no access | policy | B:policy 'two admins removing each other leave one' | done |
| R11-54 | Acceptance A6: every illegal state transition is rejected | M6 | none | n/a | system | B:stories and B:policy edge tables; B:issues 'walks the states and refuses every illegal edge'; missing: exhaustive tables for files, runs, candidates | partial |
| R11-55 | Acceptance A6: authorization is tested exhaustively | M6 | none | n/a | policy | B:stories and B:policy edge tables; B:issues 'walks the states and refuses every illegal edge'; missing: exhaustive tables for files, runs, candidates | partial |
| R11-56 | Acceptance A6: every visible control persists after reload | M6 | none | n/a | all roles | none yet | todo |
| R11-57 | Acceptance A7: solo owner publishes end to end from a phone | M2 | none | 2/01 Home; 4/01 Queue | ADMIN | none yet | todo |
| R11-58 | Acceptance A7: staff submission with two competing suggestions | M3 | none | 3/10 Revisions | Desk editor | none yet | todo |
| R11-59 | Acceptance A7: unresolved name blocks batch approval | M4 | none | 3/09 Conflict | Desk editor | none yet | todo |
| R11-60 | Acceptance A7: approved story changed before release | M3 | none | 3/09 Conflict | Publisher | B:stories 'checks permission, text and blockers again...' (tampered text is not released); missing: nothing for issues beyond B:issues 'voids approval' | partial |
| R11-61 | Acceptance A7: PDF-only release | M2 | none | 3/08 Schedule | Publisher | B:issues 'walks the states and refuses every illegal edge'; missing: end-to-end through the screens | partial |
| R11-62 | Acceptance A7: story-only release | M3 | none | 3/08 Schedule | Publisher | B:stories 'allows only the legal commands from <state>'; missing: end-to-end through the screens | partial |
| R11-63 | Acceptance A7: atomic combined release failure publishes nothing | M3 | none | 3/09 Conflict | Publisher | none yet | todo |
| R11-64 | Acceptance A7: scheduled issue rollover | M3 | none | 3/08 Schedule | Publisher | none yet | todo |
| R11-65 | Acceptance A7: historical issue discovery | M2 | none | 1/06 Archive | Public | none yet | todo |
| R11-66 | Acceptance A7: removed child photo | M4 | none | 3/03 Media phone handoff | Desk editor | none yet | todo |
| R11-67 | Acceptance A7: urgent withdrawal including cached content | M2 | none | 3/09 Conflict | Publisher | B:stories 'allows each command by role and refuses the rest'; B:search '...empty at once after withdrawal'; missing: cached copies | partial |
| R11-68 | Acceptance A8: browser journeys on mobile and desktop | M6 | none | 1/01 Home; 2/01 Home | all roles | none yet | todo |
| R11-69 | Acceptance A8: keyboard-only journeys | M6 | none | n/a | all roles | none yet | todo |
| R11-70 | Acceptance A8: zoomed Hindi layouts | M6 | none | 7/02 Type | all roles | none yet | todo |
| R11-71 | Acceptance A8: visual comparison against design frames | M6 | none | all frames | n/a (process) | none yet | todo |
| R11-72 | Acceptance A8: API integration tests | M6 | none | n/a | n/a (process) | `npx vitest run` in backend (145 passed) | done |
| R11-73 | Acceptance A8: migration test | M6 | none | n/a | n/a (process) | `npm run rehearse` (backend) | done |
| R11-74 | Acceptance A8: type checking | M6 | none | n/a | n/a (process) | `npm run typecheck` (backend); `npx tsc --noEmit` in `./check.sh frontend` | done |
| R11-75 | Acceptance A8: lint | M6 | none | n/a | n/a (process) | `npm run lint` in `./check.sh frontend`; missing: no lint step for backend or worker | partial |
| R11-76 | Acceptance A8: build | M6 | none | n/a | n/a (process) | `./check.sh frontend` (next build); `npx tsc -p tsconfig.json` (backend); worker test image build | done |
| R11-77 | Acceptance A8: automated accessibility checks | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-78 | Record actual commands, outcomes and remaining manual checks | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-79 | Document limitations of the actual files tested | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-80 | Deliverable: working website | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-81 | Deliverable: tested migration | M6 | none | n/a | n/a (process) | `npm run rehearse` (backend) | done |
| R11-82 | Deliverable: screenshot comparison | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-83 | Deliverable: role and action matrix | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-84 | Deliverable: state diagrams generated from definitions | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-85 | Deliverable: API examples | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-86 | Deliverable: local run commands | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-87 | Deliverable: one-page Hindi owner guide (upload, extract, resolve exceptions, edit, approve, publish, correct) | M6 | none | gap | n/a (process) | none yet | todo |
| R11-88 | Deliverable: test evidence and known gaps reported | M6 | none | n/a | n/a (process) | none yet | todo |
| R11-89 | Acceptance A2: the worker resumes after the simulated crash without duplicating completed work | M4 | none | 5/20 Upload running | system | W:jobs 'expired_lease_is_reclaimed_or_reaped', 'lost_lease_writes_nothing_more', 'sigterm_hands_the_job_back'; missing: killing a worker mid-import and resuming | partial |
| R11-90 | Record proposed future scope separately from the built scope (not built in this assignment) | M6 | none | n/a | n/a (process) | none yet | todo |

## S10 implementation record

| Requirements | Evidence and remaining checks |
|---|---|
| R5-05–14, R5-34, R5-36–43, R11-44–55 | The workflow report generates the role matrix. `machines.test.ts` exercises every permission and every edge of the 14 backend transition tables. Integration coverage includes scoped search, export, mixed-scope bulk changes, nested source IDs, preview expiry, recovery and revoked authority at execution. The extraction worker still needs requester checks before processing files, pages, assembly and cache work. Custom role editing and credential rotation remain open. |
| R7-07, R7-13, R7-21, R7-25, R7-36–43, R7-48–51 | Generated diagrams use the application tables. Coverage includes annotation obsolescence, submissions, events and entries. Edge tests for the tables supplement existing command tests. Worker parity and exhaustive command-level coverage are still open. |
| R7-57–62, R7-69–83, R7-86–98, R11-60–67 | Combined issue release binds exact approved story copies and runs in one transaction. Comments leave the approval valid. Withdrawal blocks print assets and page search and reports the impact. Tests cover issue rollover, historical access, consent revocation and conditional asset requests. Separate unlisting and retraction workflows and browser journeys remain open. |
| R9-12–28, R9-59–65, R9-104–108 | Additive migration, positive backfill fixture, orphan report, reverse mapping, report-only legacy URL inventory, local-only backup and restore, queue inspection, authorized import replay and redacted health logs. PostgreSQL and object storage verification and the restore rehearsal are pending reviewer execution. |
| R9-66–70, R9-109 | Operations previews retention impact. Daily redaction covers closed submissions and adult and minor registrations. Public results and gallery recheck consent. Directory consent remains field-scoped. Integration tests for retention and photo removal are pending reviewer execution. |
| R9-39–53, R9-84–90, R11-56–59 | Shared offline and expired-session states, tab-local redacted story text, conflict recovery, partial results, exact controls and an axe check script. End-to-end mobile, keyboard, zoom and axe verification remain open, as do local drafts and complete state coverage outside the story editor. |

## Explicitly out of scope (from the brief)

These items are not tracked as entries because the brief says not to build them in this assignment.

- Sutradhaar itself, including any Sutradhaar consumer of the change feed (section 1, section 10).
- Social account connectors, social content generation and automated cross-platform posting (section 1).
- Video production (section 1). Readers' viewing of uploaded or embedded videos stays in scope (R1-10).
- Placeholder services or screens for deferred social automation (section 1; kept as R1-08).
- S6 advertising was dropped by the owner.
- Requiring a WhatsApp integration to submit anything (section 3 says submission must work without it; R3-184).
- Stopping after this website assignment (section 11). Proposed future scope is recorded separately (R11-90), not built.
- Standing constraints from the brief that are not features: no push, no production deploy, no live-data change, no purchases and no real messages without separate authorization (R1-03).

## Needs the owner

Facts, confirmations and credentials only the owner can supply. Recommendation first in each case.

1. **Confirm the site description and menu wording.** Recommend using the brief's example text as the seed and editing later in the CMS (R3-01, R3-25).
2. **Decide the two क्रांतिकारी collections.** Recommend building them as configurable collections with placeholder labels, not final names (R3-35, R3-36).
3. **Supply evidence for the Rashtrapati Bhavan and Atal Bihari Vajpayee directory launches.** Recommend listing them only when evidence is attached (R3-69, R3-70).
4. **Supply the achievements timeline, dated roles, and editorial sign-off for each historical claim.** Recommend no claim goes live without sign-off (R3-67 to R3-75).
5. **Supply publication details, correction policy, privacy statement, contact details and verified social links** (R3-76 to R3-80, R4-182).
6. **Confirm the installed Quark version, and whether a licensed Quark install and automation route exist.** Recommend the PDF and manifest path first; native bridge only if both exist (R6-08, R6-17).
7. **Confirm font licences and provide evidence for any legacy Hindi encodings.** Recommend no font mapping until validated (R6-05, R6-56, R6-61).
8. **Confirm the issue-window label convention and any special editions.** Recommend the brief default (13th to 13th, Asia/Kolkata) until changed (R7-63, R7-64).
9. **Sample PDFs:** answered. The owner approved them for local testing (R1-15, R6-168).
10. **Set retention periods** for submissions, minors' data, directory contacts, analytics and advertising notes (R9-66 to R9-69, R9-109).
11. **Name the staff, their roles and who is the ADMIN.** Recommend two admins, so the last-admin rule never blocks work (R5-25, R5-29, R4-188).
12. **MFA:** settled as authenticator-app codes (TOTP) with recovery codes; no provider needed (R5-33, R5-34).
13. **Supply credentials for Google sign-in and any notification provider through the protected settings only.** Recommend no credential is pasted into chat or files (R5-40, R4-208).
14. **Approve hosting and monthly cost before any production decision.** Recommend no purchase until the cost drivers in R9-113 are filled in (R9-112 to R9-114).
15. **Decide the design for admin screens with no frame** (dashboard, events, competitions, pages, advertising, analytics, operations, proof desk desktop and mobile). Recommend extending the ZIP in the same language and recording each gap (R1-26, R1-29).
16. **Define the "time saved" metric** for analytics (R4-222).
17. **Confirm the reference snapshot.** The brief names master `4219266169ce7950db29d51559a21e219d30c295`; the checkout is on `revamp/cms-pipeline` with `4219266` as HEAD (R1-16).

## S5 implementation record

| Requirements | Implementation and verification |
|---|---|
| R3-01–14, R3-16–25, R4-120–124, R4-128–132 | Site document revisions, home block resolver, public shell, and `/admin/site`. The migration seeds the existing reader layout and navigation. Covered by `home-blocks.test.ts` and the schema, activation, scheduling and link-check cases in `site-content.test.ts`. |
| R3-29–46, R3-51–57, R3-61, R3-64–65 | Seeded topic and gallery collections, collection associations, existing topic URLs, story tags and collection editing. Staff access is covered by the route inventory and admin access tests. |
| R3-47, R3-67–78, R4-125–127 | Static-page revisions, achievement evidence and team confirmation. The migration leaves page content for staff and adds no historical claims. Covered by the revision and confirmation cases in `site-content.test.ts`. |
| R4-106–119, R4-182–184 | Media library, galleries, videos and editable sharing defaults. Covered by media revocation, gallery visibility and YouTube allowlist cases in `site-content.test.ts`. |
| R3-15, advertising module | Dropped by the owner. S5 keeps the existing destination URL. |

The named home, topic group, krantikari, gallery, achievements, team and gallery-empty frames were absent from this checkout's `design-ref/`. The implementation uses existing components. Postgres integration tests are for reviewer execution.

## P1 implementation record

Quark project files cannot be read natively. Upload the PDF exported from QuarkXPress to start processing. An uploaded Quark project stays private and the exported PDF continues its waiting import.

`python -m unittest discover -s tests -p test_intake_offline.py` passed all 6 cases from `worker/`. Direct assertions passed 23 geometry-only layout cases and 43 legacy-font cases. The reviewer later ran the full worker suite against Postgres and local storage (153 passed at S7) and uploaded one real issue, Quark file plus PDF, through the browser. The other sample issues were not run again after P1.

## S7 implementation record

Work dashboard, notifications, change history, reader counts, system status, checks, unused-file review and restore screens. Routes are in `docs/api-contract.md` and recovery steps in `docs/operations-recovery.md`. Verified with 278 backend tests, 153 worker tests and a browser run of each screen. No backup has been taken yet; the status screen says so.

## S8 implementation record

Name directory, pages for people, organisations and places, wider search, archive filters and paper reading. A subject with no public story has no public page. Verified with 290 backend tests, 49 frontend tests, a production build and browser checks.

## Button and link check

Every button and link on the public and staff screens that existed after S8 was pressed in a browser against the local database. Screens added later need the same check. The complete `./check.sh` run is still to be done at the end.
