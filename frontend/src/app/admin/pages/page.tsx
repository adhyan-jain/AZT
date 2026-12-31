"use client";

import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/admin/page-parts";
import { Line, siteDesk, useDesk } from "@/components/admin/site-fields";
import { RevisionDesk } from "@/components/admin/site-revisions";
import { Button } from "@/components/ui/button";

type Row = { slug: string; revisions: { payload: { title?: string }; state: string }[] };

export default function PagesDesk() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [slug, setSlug] = useState("");
  const { data, error, reload } = useDesk<Row[]>(`${siteDesk}/pages?q=${encodeURIComponent(search)}`);
  return <>
    <PageHeader title="स्थायी पेज" />
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q); }}>
        <Line label="पता खोजें" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" variant="secondary">खोजें</Button>
      </form>
      {error ? <ErrorState message="पेज नहीं खुले।" onRetry={reload} /> : !data ? <LoadingState /> : !data.length ? <EmptyState title="कोई पेज नहीं मिला" />
        : <ul className="flex flex-wrap gap-2">{data.map((row) => <li key={row.slug}>
          <Button aria-pressed={slug === row.slug} variant="secondary" onClick={() => setSlug(row.slug)}>
            {row.revisions[0]?.payload.title || row.slug}
          </Button>
        </li>)}</ul>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("slug");
        if (typeof value === "string") setSlug(value.trim().normalize());
      }}>
        <Line name="slug" label="नए पेज का पता" required maxLength={180} pattern="[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*" />
        <Button type="submit" variant="secondary">पेज खोलें</Button>
      </form>
      {slug && <section className="space-y-3 border-t border-border pt-4">
        <h2 className="font-heading text-headline-story">{`/pages/${slug}`}</h2>
        <RevisionDesk key={slug} section="page" slug={slug} onSaved={reload} />
      </section>}
    </div>
  </>;
}
