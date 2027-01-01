import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchEdition } from "@/lib/api";
import { loadCurrentIssue } from "@/lib/content";
import { hasDigitalCopy, issueRange } from "@/lib/issues";
import { issuePath, publicMetadata } from "@/lib/metadata";
import { issueLinks, site } from "@/lib/nav";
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
  return publicMetadata(issuePath(edition.slug), range, edition.description || `${site.name} का ${range} का अंक ऑनलाइन पढ़ें।`, edition.shareImage);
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
          <EmptyState title="अभी कोई अंक उपलब्ध नहीं" text="पहला अंक अपलोड होते ही यहाँ खुलेगा।">
            <Link href="/" className={buttonClass()}>
              मुखपृष्ठ पर जाएँ
            </Link>
          </EmptyState>
        ) : (
          <LoadError message="अंक की जानकारी लोड नहीं हो सकी।" />
        )}
      </Message>
    );
  }

  const edition = await loadEdition(slug);
  if (edition === "failed") {
    return (
      <Message>
        <LoadError message="यह अंक अभी नहीं खुल सका।" />
      </Message>
    );
  }
  if (!edition) notFound();
  if (!hasDigitalCopy(edition)) {
    return (
      <Message>
        <EmptyState title="डिजिटल प्रति उपलब्ध नहीं" text={issueRange(edition)}>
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

  return <EpaperViewerClient key={issue.slug} edition={issue} stories={stories} />;
}
