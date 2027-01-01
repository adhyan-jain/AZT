import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { fetchSubjects } from "@/lib/api";
import { janakpuriSearch, subjectHref, subjectKinds, type SubjectKind, type SubjectOption } from "@/lib/subjects";

export function generateMetadata() {
  return publicMetadata("/subjects", "News Subjects");
}

export default async function SubjectsPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; page?: string }> }) {
  const query = await searchParams;
  const kind = Object.hasOwn(subjectKinds, query.kind ?? "") ? query.kind as SubjectKind : "PERSON";
  const q = typeof query.q === "string" ? query.q.slice(0, 150) : "";
  const page = Math.min(1000, Math.max(1, Number.parseInt(query.page ?? "", 10) || 1));
  const href = (next: number) => `/subjects?${new URLSearchParams({ kind, q, page: String(next) })}`;
  const found: { data: SubjectOption[]; hasMore: boolean } | null = await fetchSubjects(new URLSearchParams({ kind, q, page: String(page) }).toString()).catch(() => null);
  return <div className="page-wrap public-page space-y-4">
    <h1 className="font-heading text-headline-lead">{subjectKinds[kind].label}</h1>
    <nav className="flex flex-wrap gap-2" aria-label="News subjects">
      {Object.entries(subjectKinds).map(([key, item]) => <Link key={key} aria-current={kind === key ? "page" : undefined} href={`/subjects?kind=${key}`} className={buttonClass(kind === key ? "primary" : "secondary")}>{item.label}</Link>)}
    </nav>
    {kind === "PLACE" && <Link href={janakpuriSearch} className={buttonClass("secondary")}>Janakpuri</Link>}
    <form action="/subjects" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="kind" value={kind} />
      <label className="flex max-w-full flex-col gap-1">Name<input className={controlClass} type="search" name="q" defaultValue={q} maxLength={150} /></label>
      <button className={buttonClass()} type="submit">Search</button>
    </form>
    {!found ? <LoadError message="Could not load list." /> : !found.data.length ? <EmptyState title="No names found yet" /> :
      <ul className="divide-y divide-border">{found.data.map((item) => <li key={item.id}><Link className={buttonClass("link")} href={subjectHref(item)}>{item.name}</Link></li>)}</ul>}
    <div className="flex flex-wrap gap-2">
      {page > 1 && <Link href={href(page - 1)} className={buttonClass("secondary")}>Previous list</Link>}
      {found?.hasMore && <Link href={href(page + 1)} className={buttonClass("secondary")}>More names</Link>}
    </div>
  </div>;
}
