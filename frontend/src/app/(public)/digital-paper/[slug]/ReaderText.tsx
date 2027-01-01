"use client";

import { useEffect, useState, type ReactNode } from "react";
import Highlight from "@/components/azt/highlight";
import { EmptyState, LoadingState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { api, errorStatus } from "@/lib/api";

export default function ReaderText({ slug, page, terms, stories, onPageReady }: { slug: string; page: number; terms: string[]; stories: ReactNode; onPageReady: (page: number) => void }) {
  const [text, setText] = useState<{ text: string; printLabel: string | null } | "missing" | "failed">();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get<{ data: { text: string; printLabel: string | null } }>(`/api/issue-text/${encodeURIComponent(slug)}/${page}`, { signal: controller.signal, anonymous: true }).then(
      ({ data }) => { setText(data); onPageReady(page); },
      (error) => { if (!controller.signal.aborted) setText(errorStatus(error) === 404 ? "missing" : "failed"); },
    );
    return () => controller.abort();
    // The parent passes a new onPageReady on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, page, retry]);
  return <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-paper text-charcoal lg:flex-row">
    <section className="flex-1 p-4" aria-label="Page text">
      {!text ? <LoadingState /> : text === "missing" ? <EmptyState title="Text for this page is not available yet" /> : text === "failed" ?
        <LoadError message="Could not load page text." onRetry={() => { setText(undefined); setRetry((n) => n + 1); }} /> :
        <div className="mx-auto max-w-prose">
          <h2 className="mb-3 font-heading text-headline-story">Page {text.printLabel ?? page}</h2>
          <p className="whitespace-pre-wrap break-words"><Highlight text={text.text} terms={terms} /></p>
        </div>}
    </section>
    {stories}
  </div>;
}
