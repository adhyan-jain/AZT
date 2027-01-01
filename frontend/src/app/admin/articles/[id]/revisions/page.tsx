"use client";

import { diffWords } from "diff";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { EmptyState, ErrorState, LoadingState, NoAccess, PageHeader } from "@/components/admin/page-parts";
import { revisionFields } from "@/components/admin/story-review";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";
import { allows } from "@/lib/workflow";
import type { AdminArticle, Draft, Revision } from "@/types/api";

const when = (r: Revision) => r.createdAt ? formatDateTime(r.createdAt) : "";
const label = (r: Revision) => `Revision ${r.number ?? r.id}, ${when(r)}${r.actor?.name ? `, ${r.actor.name}` : ""}`;
const value = (r: Revision, key: keyof Draft) => {
  const field = r[key];
  return Array.isArray(field) ? field.join(", ") : field ?? "";
};
const segmenter = new Intl.Segmenter("hi", { granularity: "word" });

export default function RevisionsPage() {
  const { id } = useParams<{ id: string }>();
  return <Revisions key={id} id={id} />;
}

function Revisions({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<{ article: AdminArticle; list: Revision[] } | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [confirm, setConfirm] = useState<Revision | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback((signal?: AbortSignal) => Promise.all([
      api.get<{ data: AdminArticle }>(`/api/admin/articles/${id}`, { signal }),
      api.get<{ data: Revision[] }>(`/api/admin/articles/${id}/revisions`, { signal }),
    ]).then(([article, history]) => {
      if (signal?.aborted) return;
      setData({ article: article.data, list: history.data });
      setError("");
      setForbidden(false);
    }, (err: unknown) => {
      if (signal?.aborted) return;
      setForbidden(errorStatus(err) === 403);
      setError(errorMessage(err, "बदलावों की सूची लोड नहीं हो सकी।"));
    }), [id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (forbidden) return <NoAccess />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState />;

  const { article, list } = data;
  const first = list.find((r) => String(r.id) === from) ?? list.find((r) => r.id !== article.working.id);
  const second = list.find((r) => String(r.id) === to) ?? article.working;
  const options = list.map((r) => ({ value: String(r.id), label: label(r) }));

  async function restore(source: Revision) {
    setBusy(true);
    try {
      await api.post(`/api/articles/${id}/restore-revision`, { revisionId: source.id, expectedVersion: article.version });
      toast({ message: "पुरानी प्रति नए मसौदे में आ गई।" });
      router.push(`/admin/articles/${id}`);
    } catch (err) {
      toast({ message: errorMessage(err, "प्रति वापस नहीं लाई जा सकी।") });
      await load();
    } finally {
      setConfirm(null);
      setBusy(false);
    }
  }

  return <>
    <PageHeader title="Story history" text={article.working.title}>
      <Link href={`/admin/articles/${id}`} className={buttonClass("secondary")}>Back to story</Link>
    </PageHeader>
    {!first ? <EmptyState title="No previous revisions" /> : <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field label="First revision">{(p) => <Select {...p} options={options} value={String(first.id)} onValueChange={setFrom} />}</Field>
        <Field label="Second revision">{(p) => <Select {...p} options={options} value={String(second.id)} onValueChange={setTo} />}</Field>
      </div>
      {first.id === second.id ? <EmptyState title="Select two different revisions" /> :
        <section aria-label="Revision comparison" className="space-y-4 border border-border bg-paper p-5">
          <p className="text-meta">रेखा वाला हरा पाठ जुड़ा है। कटा हुआ लाल पाठ हटाया गया है।</p>
          {Object.entries(revisionFields).map(([field, name]) => {
            const before = value(first, field as keyof Draft);
            const after = value(second, field as keyof Draft);
            return <section key={field} className="border-t border-border pt-2">
              <h2 className="font-bold">{name}</h2>
              {before === after ? <p className="text-meta text-muted">इस field में कोई बदलाव नहीं है।</p> : (
                <p className="whitespace-pre-wrap break-words leading-relaxed">
                  {diffWords(before, after, { intlSegmenter: segmenter }).map((part, i) =>
                    part.added ? <ins key={i} className="bg-success-tint text-success-ink">{part.value}</ins> :
                    part.removed ? <del key={i} className="bg-red-tint text-newspaper-red-dark">{part.value}</del> : part.value)}
                </p>
              )}
            </section>;
          })}
        </section>}
      {!article.deletedAt && allows(article.allowedActions, "draft.edit") && <div className="my-4 flex flex-wrap gap-2">
        {first.id !== article.working.id && <Button onClick={() => setConfirm(first)}>Make draft from first revision</Button>}
        {second.id !== first.id && second.id !== article.working.id && <Button variant="secondary" onClick={() => setConfirm(second)}>Make draft from second revision</Button>}
      </div>}
    </>}
    <ConfirmDialog open={!!confirm} title="Make draft from revision"
      text="अभी की प्रति इतिहास में रहेगी। वेबसाइट पर प्रकाशित खबर अपने आप नहीं बदलेगी।"
      confirmLabel="Make draft from revision" busy={busy} onConfirm={() => { if (confirm) void restore(confirm); }}
      onClose={() => { if (!busy) setConfirm(null); }} />
  </>;
}
