export interface Edition {
  id: string;
  title: string;
  slug: string;
  startDate: string;
  endDate: string;
  pdfUrl: string;
  coverImage: string;
  coverThumb?: string | null;
  shareImage?: string | null;
  releasedAt?: string | null;
  description: string;
  createdAt: string;
  /** Issues published through the upload pipeline have pages instead of a pdfUrl. */
  special?: boolean;
  publication?: "UNRELEASED" | "LIVE" | "WITHDRAWN";
  pageCount?: number;
  printAvailable?: boolean;
  pages?: { pageNumber: number; printLabel?: string | null }[];
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  featuredImage: string;
  shareImage?: string | null;
  firstPublishedAt?: string | null;
  releasedAt?: string | null;
  imageAlt?: string | null;
  imageCredit?: string | null;
  imageCaption?: string | null;
  pdfPageNumber: number | null;
  isPublished: boolean;
  isHighlighted: boolean;
  standalone: boolean;
  createdAt: string;
  updatedAt: string;
  correctionNote?: string | null;
  editionId: string;
  score: number;
  author?: string;
  edition?: Edition;
  /** Checked links to pages of live issues. */
  pages?: { editionSlug: string; editionTitle: string; pageNumber: number }[];
  regions?: Region[];
  communities?: Community[];
  categories?: Category[];
  tags?: Category[];
  subjects?: { name: string; path: string }[];
}

export interface AdminProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  bio: string;
  image: string;
  journey: string;
  foundedYear: number;
}

export interface Region {
  id: string;
  name: string;
  slug: string;
}

export interface Community {
  id: string;
  name: string;
  slug: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
}
