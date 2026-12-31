import type { SubjectOption } from "../lib/subjects";
/**
 * Shapes for docs/api-contract.md. The contract names the fields but not the
 * exact JSON, so anything here the backend has not implemented yet is an assumption.
 */
export type Id = number | string;
export type AllowedActions = (string | { action: string; allowed: boolean })[];
export type Blocker = { code: string; message: string; messageHi: string };
export type Publication = "UNRELEASED" | "LIVE" | "WITHDRAWN";

export type FileIssue = { code: string; severity: string; message: string; messageHi?: string; page?: number };
export type FileState = "UPLOADING" | "CHECKING" | "READY" | "REJECTED" | "CANCELLED" | "REPLACED" | "NEEDS_EXPORT" | "ARCHIVED" | "INTERRUPTED";
export type EditionFile = {
  id: Id;
  name: string;
  size: number;
  sha256?: string;
  state: FileState;
  kind?: "PDF" | "QUARK" | "BUNDLE" | "TEXT";
  exportForId?: Id | null;
  importId?: Id | null;
  scanStatus?: "CLEAN" | "NOT_SCANNED" | "INFECTED" | "UNAVAILABLE" | null;
  progress?: number;
  pageCount?: number | null;
  pagesRead?: number;
  uploadedParts?: (number | { partNumber: number })[];
  issues?: FileIssue[];
};

export type StoryAssignmentRole = "AUTHOR" | "EDITOR" | "REVIEWER";
export type StaffOption = { id: number; name: string | null };
export type Assignment = {
  id: number; userId: number; role?: StoryAssignmentRole; dueAt?: string | null; note?: string | null;
  user: StaffOption & { status: string };
};
export type AnnotationState = "OPEN" | "ACCEPTED" | "REJECTED" | "RESOLVED" | "OBSOLETE";
export type Annotation = {
  id: number; revisionId: Id; kind: "COMMENT" | "SUGGESTION"; state: AnnotationState; field: string;
  quote?: string | null; text: string; replacement?: string | null; blocking: boolean; author: { name?: string | null };
};

export type AdminEdition = {
  id: Id;
  title: string;
  slug: string;
  startDate: string;
  endDate: string;
  version: number;
  publication: Publication;
  coverPage?: number;
  files?: EditionFile[];
  pages?: { pageNumber: number; state?: string; printLabel?: string | null }[];
  /** The file `pages` and `blockers` describe: the one awaiting approval. */
  fileId?: Id | null;
  /** What readers get now; null unless the issue is live. */
  liveFileId?: Id | null;
  liveCoverPage?: number | null;
  blockers?: Blocker[];
  allowedActions?: AllowedActions;
  assignments?: Assignment[];
  needsOwner?: boolean;
  deniedActions?: Record<string, string>;
  takedown?: { pages: number; clips: number; searchPages: number; legacyCopies: number } | null;
  approval?: { fileId?: Id | null; valid?: boolean; stories?: IssueStory[] | null; storyCount?: number } | null;
};

export type IssueStory = { id: Id; revisionId: Id; expectedVersion: number };

export type RevisionState = "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED" | "SCHEDULED" | "RELEASED" | "SUPERSEDED";

export type Draft = {
  title: string;
  excerpt: string;
  content: string;
  author: string;
  featuredImage: string;
  imageAlt: string;
  imageCredit: string;
  imageCaption: string;
  regionIds: Id[];
  communityIds: Id[];
  categoryIds: Id[];
  tagIds: Id[];
  subjectIds: Id[];
};

export type Revision = Partial<Draft> & {
  number?: number;
  id: Id;
  state: RevisionState;
  contentHash?: string;
  publishAt?: string;
  reason?: string;
  createdAt?: string;
  actor?: { name?: string | null; email?: string } | null;
};

export type PageLink = { editionFileId: Id; pageNumber: number; archived?: boolean; regions?: { x: number; y: number; w: number; h: number }[] };

export type AdminArticle = {
  subjectOptions?: SubjectOption[];
  id: Id;
  slug: string;
  version: number;
  publication: Publication;
  working: Revision;
  deletedAt?: string | null;
  assignments?: Assignment[];
  needsOwner?: boolean;
  annotations?: Annotation[];
  live?: Revision | null;
  pages?: PageLink[];
  blockers?: Blocker[];
  allowedActions?: AllowedActions;
};

export type QueueRow = {
  id: Id;
  slug: string;
  version: number;
  deletedAt?: string | null;
  assignments: Assignment[];
  needsOwner: boolean;
  allowedActions: AllowedActions;
  title: string;
  state: RevisionState;
  publication?: Publication;
  author?: string;
  updatedAt: string;
};

export type SearchResult = {
  type: "story" | "issue" | "page" | "person" | "organisation" | "event" | "directory" | "place" | "topic" | "community";
  title: string;
  snippet: string;
  matches?: ([number, number] | { start: number; end: number })[];
  url: string;
  date?: string | null;
  editionLabel?: string;
  pageNumber?: number;
};

// --- Extraction and proof desk ---

export type RunState = "QUEUED" | "RUNNING" | "REVIEW_READY" | "PARTIAL" | "COMPLETED" | "FAILED" | "CANCELLED" | "NEEDS_EXPORT" | "PREFLIGHT" | "PAUSED" | "BLOCKED";
export type PageState = "PENDING" | "RUNNING" | "DONE" | "FAILED";
export type CandidateState = "NEEDS_REVIEW" | "VERIFIED" | "EXCLUDED" | "DRAFT_CREATED" | "LINKED" | "SPLIT" | "MERGED" | "SUPERSEDED";
export type CandidateKind = "STORY" | "AD" | "NOTICE" | "UNCERTAIN";
export type BlockRole = "HEADLINE" | "DECK" | "BYLINE" | "BODY" | "CAPTION" | "IMAGE";

export type Counts = { total: number; needsReview: number; unresolved: number; ads: number; verified: number; excluded: number; drafted: number };
export type Flag = { code: string; message?: string; messageHi?: string; page?: number; bbox?: number[]; critical?: boolean; resolution?: string | null };

export type Box = [number, number, number, number];

export type Block = {
  id: number;
  pageNumber: number;
  /** [x0, y0, x1, y1] as fractions of the page, origin top left. */
  bbox: Box;
  role: BlockRole;
  text: string;
  transcript?: string | null;
  detached?: boolean;
  source: "TEXT" | "OCR" | "MANUAL";
  confidence: number | null;
  order: number;
};

export type CandidateSummary = {
  id: number;
  runId: number;
  state: CandidateState;
  kind: CandidateKind;
  title: string | null;
  byline: string | null;
  confidence: number | null;
  flags: Flag[] | null;
  order: number;
  articleId: number | null;
  version: number;
  pages: number[];
  firstLine?: string;
  wordCount?: number;
  reasons?: string[];
  crop?: { pageNumber: number; bbox: Box } | null;
};

export type Candidate = CandidateSummary & { blocks: Block[] };

export type RunListItem = {
  id: number;
  editionFileId: number;
  state: RunState;
  createdAt: string;
  pageCount: number;
  pagesDone: number;
  failedPages: number[];
  stories?: number;
  counts: Counts;
};

export type Run = {
  deniedActions?: Record<string, string>;
  allowedActions?: AllowedActions;
  id: number;
  editionFileId: number;
  editionId: number;
  state: RunState;
  createdAt: string;
  counts: Counts;
  proofCounts?: { missing: number; sensitive: number };
  pages: { pageNumber: number; state: PageState; error: string | null; counts: Counts }[];
  candidates: CandidateSummary[];
};

export type RunPage = {
  allowedActions?: AllowedActions;
  runId: number;
  runState: RunState;
  pageNumber: number;
  pageCount: number;
  state: PageState;
  error: string | null;
  widthPt: number | null;
  heightPt: number | null;
  image: { preview: string; thumb: string };
  candidates: Candidate[];
};

export type Drafted = { candidateId: number; articleId: number | null; missingImages: number; created: boolean };

export type ProofDetails = {
  undo: boolean;
  current: { title: string | null; text: string };
  matches: {
    priorId?: number;
    earlierDecision?: string | null;
    articleId: number | null;
    articleVersion?: number;
    original: { title: string | null; text: string } | null;
    editor: { title: string | null; text: string } | null;
  }[];
  ocr: { id: number; blockId: number; status: string; usable: boolean; result: { text: string } | null } | null;
};
