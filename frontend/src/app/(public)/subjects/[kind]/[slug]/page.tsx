import { storyPath } from "@/lib/metadata";
import Link from "next/link";
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchSubject } from "@/lib/api";
import { publicMetadata } from "@/lib/public-metadata";
import { subjectHref, subjectKinds, type SubjectKind, type SubjectOption } from "@/lib/subjects";

type Landing = SubjectOption & { description: string; nameEn: string; descriptionEn: string; stories: { id: number; slug: string; title: string; excerpt: string | null }[]; hasMore: boolean };

export async function generateMetadata({ params, searchParams }: {
  params: Promise<{ kind: string; slug: string }>; searchParams: Promise<{ page?: string }>;
}) {
  const { kind, slug } = await params;
  const key = (Object.keys(subjectKinds) as SubjectKind[]).find((value) => subjectKinds[value].path === kind);
  if (!key) return { title: "News", robots: { index: false } };
  try {
    const page = Math.min(1000, Math.max(1, Number.parseInt((await searchParams).page ?? "", 10) || 1));
    const { data } = await fetchSubject(key, slug, String(page));
    if (data) {
      const item: Landing = data;
      const path = subjectHref({ kind: key, slug: item.slug });
      return publicMetadata(page > 1 ? `${path}?page=${page}` : path, item.name, item.description);
    }
  } catch (error) {
    unstable_rethrow(error);
  }
  return { title: "News", robots: { index: false } };
}

export default async function SubjectPage({ params, searchParams }: {
  params: Promise<{ kind: string; slug: string }>; searchParams: Promise<{ page?: string }>;
}) {
  const { kind, slug } = await params;
  const key = (Object.keys(subjectKinds) as SubjectKind[]).find((key) => subjectKinds[key].path === kind);
  if (!key) notFound();
  const query = await searchParams;
  const page = Math.min(1000, Math.max(1, Number.parseInt(query.page ?? "", 10) || 1));
  let item: Landing;
  try {
    const view = await fetchSubject(key, slug, String(page));
    if (view.redirect?.startsWith("/subjects/")) permanentRedirect(view.redirect);
    item = view.data;
  } catch (error) {
    unstable_rethrow(error);
    if (errorStatus(error) === 404) notFound();
    return <div className="page-wrap py-6"><LoadError message="Could not load this page." /></div>;
  }
  return <div className="page-wrap public-page space-y-4">
    <Link className={buttonClass("secondary")} href={`/subjects?kind=${key}`}>{subjectKinds[key].label}</Link>
    <h1 className="font-heading text-headline-lead">{item.name}</h1>
    {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
    {(item.nameEn || item.descriptionEn) && <details>
      <summary className="flex min-h-11 cursor-pointer items-center">In English</summary>
      <div lang="en">{item.nameEn && <p>{item.nameEn}</p>}
        {item.descriptionEn && <p className="whitespace-pre-wrap">{item.descriptionEn}</p>}</div>
    </details>}
    {item.stories.length ? <ul className="public-story-grid public-grid-feature">{item.stories.map((story) => <li key={story.id} className="py-2">
      <Link className="public-card" href={storyPath(story.id)}>
        <h2>{story.title}</h2>
        {story.excerpt && <p className="text-muted">{story.excerpt}</p>}
      </Link>
    </li>)}</ul> : <EmptyState title="No stories on this page" />}
    <div className="flex flex-wrap gap-2">
      {page > 1 && <Link className={buttonClass("secondary")} href={`${subjectHref(item)}?page=${page - 1}`}>Previous stories</Link>}
      {item.hasMore && <Link className={buttonClass("secondary")} href={`${subjectHref(item)}?page=${page + 1}`}>More stories</Link>}
    </div>
  </div>;
}
