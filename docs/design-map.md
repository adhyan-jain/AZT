# Design map

Drawings in `.local/design/`. Frames 1 (desktop) and 2 (mobile) share numbers, as do 3 and 4.
Status: **built** = matches the frame with current data; **partial** = look applied, some of the
frame needs data or an API that does not exist yet; **landing** = honest empty state only;
**not built**. All paths below are under `frontend/src/`.

## Reader (frames 1 and 2)

| Frame | Route | Components | Status | Gaps |
|---|---|---|---|---|
| 01 Home | `/` | shell, LeadingActions, IssueCover, StoryItem, SectionTitle | partial | समाज and दिल्ली sections show tagged stories, repeating lead stories if needed; photo gallery and revolutionaries bands omitted (no content) |
| 02 Topic group | `/topics/[slug]` | Breadcrumb, StoryList, EmptyState | partial | Lists stories by community, region or category tag; no topic model |
| 03, 04 Article | `/articles/[slug]` | TextSizer, ShareActions, StoryItem | partial | No page-jump between two print pages |
| 05 Search | `/search` | SearchForm, FilterChip | built | Needs the search API; `/articles` keeps its own client-side filter |
| 06 Archive | `/archive` | YearTabs, IssueCover | built | |
| 07 Paper reader | `/digital-paper/[slug]` (`current` redirects) | EpaperViewerClient, ImagePages, PDFViewerInner, PageThumbnails | partial | Uploaded issues show page images, PDF is a download; old issues use the PDF; no story regions on the page |
| 08 Krantikari, 09 Gallery, 11 Achievements | `/topics/...` | StoryList, EmptyState | landing | No models beyond tagged stories |
| 10 Directory | `/directory` | LoadError, EmptyState | partial | Shows released PDFs only, no member listing |
| 12 Team | `/about` | EmptyState | landing | No approved people data; invented people removed |
| 13 Submit news | `/about/samachar-bhejein` | EmptyState | landing | No submissions API |
| 14 Correction | `/about/sudhar` | EmptyState | landing | No API |
| 15 Advertise | `/about/vigyapan` | EmptyState | landing | No API |
| 16 Contact | `/about/sampark` | EmptyState | landing | No approved contact details |

## CMS (frames 3 and 4)

Shell for all: `components/admin/admin-shell.tsx`; page parts in `components/admin/page-parts.tsx`.

| Frame | Route | Status | Gaps |
|---|---|---|---|
| 01 Queue | `/admin/articles` | partial | Workflow states and filters; no assignee or topic |
| 02 Quick article | `/admin/articles/new`, `/admin/articles/[id]` | partial | No delete draft |
| 03 Media / phone handoff | `/admin/media` | landing | |
| 04 Upload | `/admin/editions/new`, `/admin/editions/[id]` | partial | Resume, checks, cover, approve, release, replace the PDF of a live issue, withdraw; starts, lists, cancels and retries text extraction |
| 05-07 Import and page checks | `/admin/imports/[id]` (from the issue page); `/admin/checks` | partial | Proof desk: page regions, edit, reorder, split, merge, exclude, verify, make drafts (`components/admin/desk-item.tsx`, `extraction-runs.tsx`). No list of all runs, so `/admin/checks` is still a landing page; no drawing of regions by hand or linking to an existing story. Built without comparing to the frames; awaiting approval |
| 08 Schedule | none (`/admin/editions` lists issues; a story is scheduled from its editor) | not built | |
| 09 Conflict | `/admin/articles/[id]` | built | |
| 10 Revisions | `/admin/articles/[id]/revisions` | built | `/admin/changes` is still a landing page |
| 11 People and permissions | `/admin/users` | partial | Two roles only; no permission matrix or last-seen |
| 12 Recovery | `/admin/restore` | landing | |

## States, components, tokens (frames 5, 6, 7)

| Frame | Where | Status |
|---|---|---|
| 5_01-5_02 late issue, load failure | `/` | built |
| 5_03 topic empty | `/topics/[slug]` | built |
| 5_04-5_05 search | `/search`, `/articles` | built |
| 5_06-5_08 archive | `/archive` | built |
| 5_09-5_10 reader loading and failure | `/digital-paper/[slug]` | built |
| 5_11-5_12 gallery and directory empty | landing routes | built |
| 5_15 queue empty | `/admin/articles` | built |
| 5_23 no access | AdminGuard, `NoAccess` | built |
| 19-21 upload progress, failure, page problems | `/admin/editions/[id]` | built |
| withdrawn story | `/articles/[slug]` (HTTP 200, not 410) | built |
| 5_13-5_14, 5_16-5_18, 5_22, 5_24 | none | not built; `Notice`, `EmptyState`, `OfflineState` are ready |
| 6_01-6_10 | `components/azt/`, `components/ui/`; shown at `/dev/components` (development only) | built |
| 7_01-7_02 | `app/globals.css` | built |

## No frames

These have no drawing. Build them from the shell, `PageHeader`, `Toolbar`, `DataTable` and the
state components, and get the owner's approval on the result:
events, competitions, advertising, inbox, analytics, directory administration (`/admin/directory`,
restyled, awaiting approval), operations, login and MFA (`/login`, `/login/mfa`, awaiting approval).
