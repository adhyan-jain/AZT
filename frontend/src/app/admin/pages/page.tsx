"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/admin/page-parts";
import { Line, SearchBox, siteDesk, useDesk } from "@/components/admin/site-fields";
import { RevisionDesk } from "@/components/admin/site-revisions";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";

type Row = { slug: string; revisions: { payload: { title?: string }; state: string }[] };

export default function PagesDesk() {
  const [search, setSearch] = useState("");
  const [slug, setSlug] = useState("");
  const { data, error, reload } = useDesk<Row[]>(`${siteDesk}/pages?q=${encodeURIComponent(search)}`);
  if (slug) return <>
    <PageHeader title={data?.find((row) => row.slug === slug)?.revisions[0]?.payload.title || "Add page"} text={`/pages/${slug}`} />
    {/* A plain link: unsaved work is asked about before leaving. */}
    <div className="mb-4"><Button asChild variant="secondary"><Link href="/admin/pages?list" onClick={() => setSlug("")}><ArrowLeft aria-hidden className="size-5" />All pages</Link></Button></div>
    <RevisionDesk key={slug} section="page" slug={slug} onSaved={reload} />
  </>;
  return <>
    <PageHeader title="Pages" text="जैसे हमारे बारे में, निजता और संपर्क।" />
    <div className="space-y-4">
      <div className="sm:w-96"><SearchBox label="Search pages" onSearch={setSearch} /></div>
      {error ? <ErrorState message="पेज नहीं खुले।" onRetry={reload} /> : !data ? <LoadingState /> : !data.length ? <EmptyState title="No matching pages" />
        : <ul className="divide-y divide-border border border-border-dark bg-paper">{data.map((row) => <li key={row.slug}>
          <button type="button" onClick={() => setSlug(row.slug)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-cream-dark">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{row.revisions[0]?.payload.title || row.slug}</span>
              <span className="text-meta text-muted">/pages/{row.slug}</span></span>
            {row.revisions[0] && <StatusChip status={row.revisions[0].state === "LIVE" ? "published" : "draft"} />}
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
          </button>
        </li>)}</ul>}
      <details className="border-t border-border pt-2">
        <summary className="min-h-11 cursor-pointer py-2 font-bold">Add page</summary>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          const value = new FormData(e.currentTarget).get("slug");
          if (typeof value === "string") setSlug(value.trim().normalize());
        }}>
          <Line name="slug" label="Web address name (e.g. holi-2026)" required maxLength={180} pattern="[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*" />
          <Button type="submit">Continue</Button>
        </form>
      </details>
    </div>
  </>;
}
