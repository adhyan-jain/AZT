"use client";

import { useState } from "react";
import Link from "next/link";
import Highlight from "@/components/azt/highlight";
import { EmptyState, LoadingState } from "@/components/azt/messages";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { errorMessage, fetchSearch } from "@/lib/api";
import { resultHref } from "@/lib/search-highlight";
import type { SearchResult } from "@/types/api";

export default function IssueSearch({ slug, legacy, readerHref, onPage }: {
  slug: string; legacy: boolean; readerHref: string; onPage: (page: number, terms: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ data: SearchResult[]; highlights: string[]; nextCursor?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function find(cursor?: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({ q: q.trim(), type: legacy ? "story" : "page", issue: slug });
      if (cursor) query.set("cursor", cursor);
      const found = await fetchSearch(query.toString());
      setResult(cursor && result ? { ...found, data: [...result.data, ...found.data] } : found);
    } catch (err) {
      setError(errorMessage(err, "अंक में खोज नहीं हो सकी।"));
    } finally {
      setBusy(false);
    }
  }

  return <details className="border-b border-border px-3">
    <summary className="flex min-h-11 cursor-pointer items-center">अंक में खोजें</summary>
    <form className="mb-2 flex max-w-xl flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void find(); }}>
      <div className="min-w-0 flex-1"><Field label="शब्द">{(p) => <Input {...p} type="search" required maxLength={200} value={q} onChange={(event) => { setQ(event.target.value); setResult(undefined); }} />}</Field></div>
      <Button type="submit" busy={busy}>खोजें</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {busy && <LoadingState rows={1} />}
    {result && <div className="mb-2 max-h-48 overflow-auto rounded-control bg-paper p-2 text-charcoal">
      {!result.data.length ? <EmptyState title={legacy ? "कोई खबर नहीं मिली" : "कोई पन्ना नहीं मिला"} /> : <ul className="divide-y divide-border">
        {result.data.map((hit) => <li key={hit.url} className="py-1">
          {legacy ? <Link className={buttonClass("text")} href={resultHref(`${hit.url}?${new URLSearchParams({ paper: readerHref })}`, result.highlights)}>
            {hit.title}
          </Link> : <Button variant="text" onClick={() => { if (hit.pageNumber) onPage(hit.pageNumber, result.highlights); }}>पन्ना {hit.pageNumber}</Button>}
          <p><Highlight text={hit.snippet} terms={result.highlights} /></p>
        </li>)}
      </ul>}
      {result.nextCursor && <Button variant="secondary" busy={busy} onClick={() => void find(result.nextCursor)}>{legacy ? "और खबरें" : "और पन्ने"}</Button>}
    </div>}
  </details>;
}
