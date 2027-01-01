import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchEdition } from "@/lib/api";
import { loadCurrentIssue, loadEditions } from "@/lib/content";
import { hasDigitalCopy, issueRange } from "@/lib/issues";
import { issuePath } from "@/lib/metadata";
import { publicMetadata } from "@/lib/public-metadata";
import { issueLinks } from "@/lib/nav";
import { loadPublicationBrand } from "@/lib/site-api";
import type { Article, Edition } from "@/types";
import EpaperViewerClient from "./EpaperViewerClient";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type IssueStory = Article & { pageLinks?: { pageNumber: number; regions: unknown }[] };

/** `null` = not found; "failed" = the API could not be reached. */
async function loadEdition(slug: string): Promise<(Edition & { articles?: IssueStory[] }) | null | "failed"> {
  try {
    return (await fetchEdition(slug)).data ?? null;
  } catch (err) {
    unstable_rethrow(err);
    return errorStatus(err) === 404 ? null : "failed";
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const edition = slug === "current" ? null : await loadEdition(slug);
  if (!edition || edition === "failed" || !hasDigitalCopy(edition)) {
    return { title: "Issue", robots: { index: false, follow: false } };
  }
  const range = issueRange(edition);
  const { name } = await loadPublicationBrand();
  return publicMetadata(issuePath(edition.slug), range, edition.description || `Read the ${range} issue of ${name} online.`, edition.shareImage);
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="page-wrap public-page">{children}</div>;
}

export default async function EpaperPage({ params, searchParams }: Props) {
  const { slug } = await params;

  if (slug === "current") {
    const issue = await loadCurrentIssue();
    if (issue) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") query.set(key, value);
      redirect(`/digital-paper/${encodeURIComponent(issue.edition.slug)}${query.size ? `?${query}` : ""}`);
    }
    return (
      <Message>
        {issue === undefined ? (
          <EmptyState title="No issue available yet" text="The first issue will appear here once uploaded.">
            <Link href="/" className={buttonClass()}>
              Go to Home
            </Link>
          </EmptyState>
        ) : (
          <LoadError message="Could not load issue details." />
        )}
      </Message>
    );
  }

  const edition = await loadEdition(slug);
  if (edition === "failed") {
    return (
      <Message>
        <LoadError message="Could not open this issue right now." />
      </Message>
    );
  }
  if (!edition) notFound();
  if (!hasDigitalCopy(edition)) {
    return (
      <Message>
        <EmptyState title="Digital copy not available" text={issueRange(edition)}>
          <Link href={issueLinks.archive.href} className={buttonClass()}>
            {issueLinks.archive.label}
          </Link>
        </EmptyState>
      </Message>
    );
  }

  const { articles = [], ...issue } = edition;
  // The edition endpoint also returns drafts; never send those to the browser.
  const stories = articles
    .filter((a) => a.isPublished !== false)
    .map(({ id, slug, title, pdfPageNumber, pageLinks }) => ({ id, slug, title, pdfPageNumber, pageLinks }));

  // If the list cannot be loaded, the paper still opens without the previous and next buttons.
  const editions = ((await loadEditions()) ?? [])
    .filter(hasDigitalCopy)
    .sort((a, b) => +new Date(a.startDate) - +new Date(b.startDate))
    .map((item) => ({ slug: item.slug, label: issueRange(item) }));

  return <EpaperViewerClient key={issue.slug} edition={issue} stories={stories} editions={editions} />;
}
