"use client";

import { diffWords } from "diff";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { stateChip } from "@/lib/state-chip";
import { plainText } from "@/lib/text";
import { allows } from "@/lib/workflow";
import type { AdminArticle, Revision } from "@/types/api";

const when = (r: Revision) => (r.createdAt ? formatDate(r.createdAt, { dateStyle: "medium", timeStyle: "short" }) : "");
const text = (r: Revision) => `${r.title ?? ""}\n\n${plainText(r.content ?? "")}`;
const stateName = { draft: "मसौदा", review: "जाँच में", returned: "वापस भेजी", approved: "मंज़ूर", scheduled: "समय तय", published: "प्रकाशित" } as Record<string, string>;

export default function RevisionsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<{ article: AdminArticle; list: Revision[] } | null>(null);
  const [picked, setPicked] = useState<Revision["id"]>();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([api.get<{ data: AdminArticle }>(`/api/admin/articles/${id}`), api.get<{ data: Revision[] }>(`/api/admin/articles/${id}/revisions`)]).then(
        ([a, r]) => {
          setData({ article: a.data, list: r.data });
          setError("");
        },
        (err) => setError(errorMessage(err, "बदलावों की सूची लोड नहीं हो सकी।")),
      ),
    [id],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState />;

  const { article, list } = data;
  const current = article.working;
  const older = list.filter((r) => r.id !== current.id);
  const chosen = older.find((r) => r.id === picked) ?? older[0];

  async function restore() {
    setBusy(true);
    try {
      await api.post(`/api/articles/${id}/restore-revision`, { revisionId: chosen.id });
      toast({ message: "पुरानी प्रति नए मसौदे में आ गई" });
      router.push(`/admin/articles/${id}`);
    } catch (err) {
      toast({ message: errorMessage(err, "प्रति वापस नहीं लाई जा सकी।") });
      setBusy(false);
    }
    setConfirm(false);
  }

  return (
    <>
      <PageHeader title="खबर के बदलाव" text={current.title}>
        <Link href={`/admin/articles/${id}`} className={buttonClass("secondary")}>
          खबर पर लौटें
        </Link>
      </PageHeader>
      {!chosen ? (
        <EmptyState title="अभी कोई पुरानी प्रति नहीं है" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <section aria-label="तुलना" className="order-2 min-w-0 border border-border bg-paper p-5 lg:order-none">
            <h2 className="mb-2 font-bold">{when(chosen)} की प्रति, अभी वाली से तुलना</h2>
            <p className="whitespace-pre-wrap break-words leading-[1.9]">
              {diffWords(text(chosen), text(current), { intlSegmenter: new Intl.Segmenter("hi", { granularity: "word" }) }).map((part, i) =>
                part.added ? (
                  <ins key={i} className="bg-success-tint text-success-ink">
                    {part.value}
                  </ins>
                ) : part.removed ? (
                  <del key={i} className="bg-red-tint text-newspaper-red-dark">
                    {part.value}
                  </del>
                ) : (
                  part.value
                ),
              )}
            </p>
            <p className="my-3 text-meta text-muted">रेखा वाला हरा: बाद में जोड़ा गया। कटा हुआ लाल: बाद में हटाया गया।</p>
            {allows(article.allowedActions, "draft.edit") && <Button onClick={() => setConfirm(true)}>यह प्रति वापस लाएँ</Button>}
          </section>
          <ul aria-label="पुरानी प्रतियाँ">
            {older.map((r) => (
              <li key={r.id} className="border-b border-border">
                <button type="button" aria-pressed={r.id === chosen.id} onClick={() => setPicked(r.id)} className="w-full min-h-12 px-3 py-2 text-left aria-pressed:bg-red-tint">
                  <span className="block font-bold">{stateName[stateChip(r.state)[0]] ?? r.state}</span>
                  <span className="block text-meta text-muted">
                    {when(r)} · {r.actor?.name || r.actor?.email || "अज्ञात"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        title="पुरानी प्रति वापस लाएँ?"
        text="यह एक नए मसौदे में आएगी। अभी की प्रति इतिहास में बनी रहेगी और वेबसाइट अपने आप नहीं बदलेगी।"
        confirmLabel="वापस लाएँ"
        busy={busy}
        onConfirm={restore}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}
