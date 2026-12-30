/**
 * Shapes for docs/api-contract.md. The contract names the fields but not the
 * exact JSON, so anything here the backend has not implemented yet is an assumption.
 */
export type Id = number | string;
export type AllowedActions = (string | { action: string; allowed: boolean })[];
export type Blocker = { code: string; message: string; messageHi: string };
export type Publication = "UNRELEASED" | "LIVE" | "WITHDRAWN";

export type FileIssue = { code: string; severity: string; message: string; messageHi?: string; page?: number };
export type FileState = "UPLOADING" | "CHECKING" | "READY" | "REJECTED" | "CANCELLED" | "REPLACED";
export type EditionFile = {
  id: Id;
  name: string;
  size: number;
  sha256?: string;
  state: FileState;
  progress?: number;
  uploadedParts?: (number | { partNumber: number })[];
  issues?: FileIssue[];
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
  pages?: { pageNumber: number; state?: string }[];
  /** The file `pages` and `blockers` describe: the one awaiting approval. */
  fileId?: Id | null;
  /** What readers get now; null unless the issue is live. */
  liveFileId?: Id | null;
  blockers?: Blocker[];
  allowedActions?: AllowedActions;
  approval?: { fileId?: Id | null; valid?: boolean } | null;
};

export type RevisionState = "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED" | "SCHEDULED" | "RELEASED" | "SUPERSEDED";

export type Draft = {
  title: string;
  excerpt: string;
  content: string;
  author: string;
  featuredImage: string;
  imageAlt: string;
  imageCredit: string;
  regionIds: Id[];
  communityIds: Id[];
  categoryIds: Id[];
};

export type Revision = Partial<Draft> & {
  id: Id;
  state: RevisionState;
  contentHash?: string;
  publishAt?: string;
  reason?: string;
  createdAt?: string;
  actor?: { name?: string | null; email?: string } | null;
};

export type PageLink = { editionFileId: Id; pageNumber: number };

export type AdminArticle = {
  id: Id;
  slug: string;
  version: number;
  publication: Publication;
  working: Revision;
  live?: Revision | null;
  pages?: PageLink[];
  blockers?: Blocker[];
  allowedActions?: AllowedActions;
};

export type QueueRow = {
  id: Id;
  title: string;
  state: RevisionState;
  publication?: Publication;
  author?: string;
  updatedAt: string;
};

export type SearchResult = {
  type: "story" | "issue" | "page";
  title: string;
  snippet: string;
  matches?: ([number, number] | { start: number; end: number })[];
  url: string;
  date?: string;
  editionLabel?: string;
  pageNumber?: number;
};
