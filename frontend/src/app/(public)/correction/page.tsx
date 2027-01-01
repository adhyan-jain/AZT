import { publicMetadata } from "@/lib/public-metadata";
import SubmissionForm, { FormHeading } from "@/components/submissions/form";
import { Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { errorStatus, fetchArticle } from "@/lib/api";
import { copy } from "@/lib/submissions";
import type { Article } from "@/types";

export function generateMetadata() {
  return publicMetadata("/correction", copy.CORRECTION.heading);
}

export default async function CorrectionPage({ searchParams }: { searchParams: Promise<{ article?: string | string[] }> }) {
  const { article: slug } = await searchParams;
  let article: Article | null = null;
  let unavailable = false;
  if (typeof slug === "string" && slug) {
    try {
      article = (await fetchArticle(slug)).data as Article;
    } catch (error) {
      unavailable = ![404, 410].includes(errorStatus(error) ?? 0);
    }
  }
  const pages = article?.pages?.map(({ pageNumber }) => pageNumber) ?? [];
  if (!pages.length && article?.pdfPageNumber) pages.push(article.pdfPageNumber);
  return <div className="page-wrap public-page">
    <FormHeading title={copy.CORRECTION.heading} intro={copy.CORRECTION.intro} />
    {slug && !article && <div className="mb-4">
      {unavailable ? <LoadError message="Could not load story details." /> : <Notice tone="warning">This story was not found. You can enter the correct link below.</Notice>}
    </div>}
    <SubmissionForm mode="CORRECTION" key={article?.slug ?? ""} article={article ? { slug: String(article.id), title: article.title, date: article.createdAt, pages } : undefined} />
  </div>;
}
