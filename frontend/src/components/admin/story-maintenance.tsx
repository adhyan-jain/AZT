"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { allows } from "@/lib/workflow";
import type { AdminArticle, Id } from "@/types/api";
import type { AssignmentWrite } from "./assignments";

type Impact = { revisions: number; annotations: number; pages: number; candidates: number; assignments: number;
  submissions: number; events: number; released: boolean; purgeAfter: string | null; retentionPending: boolean };

export default function StoryMaintenance({ article, disabled, write }: {
  article: AdminArticle; disabled: boolean; write: AssignmentWrite;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [confirm, setConfirm] = useState<"trash" | "purge" | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const edit = allows(article.allowedActions, "draft.edit");
  const purge = allows(article.allowedActions, "article.purge");
  const changeSlug = allows(article.allowedActions, "publication.correct") && !article.deletedAt;
  const unreleased = article.publication === "UNRELEASED";
  const base = `/api/articles/${article.id}`;

  async function run(work: () => Promise<void>, inDialog = false) {
    setBusy(true);
    setError("");
    try {
      await work();
      if (inDialog) setConfirm(null);
    } catch (err) {
      setError(errorMessage(err, "यह काम नहीं हो सका।"));
    } finally {
      setBusy(false);
    }
  }
  async function preview(kind: "trash" | "purge") {
    await run(async () => {
      setImpact((await api.get<{ data: Impact }>(`/api/admin/articles/${article.id}/impact`)).data);
      setTyped("");
      setConfirm(kind);
    });
  }
  const references = impact ? `${impact.revisions} प्रतियाँ, ${impact.annotations} टिप्पणियाँ और सुझाव, ${impact.pages} पन्नों के जोड़, ${impact.assignments} सौंपे हुए काम, ${impact.candidates} छपे हिस्से, ${impact.submissions} पाठक संदेश और ${impact.events} कार्यक्रम।` : "";

  const purgeReason = impact?.released ? "प्रकाशित खबर मिटाई नहीं जा सकती।"
    : impact?.candidates || impact?.submissions || impact?.events ? "इस खबर से जुड़े रिकॉर्ड हैं।"
    : impact?.purgeAfter && impact.retentionPending ? `${formatDate(impact.purgeAfter)} के बाद मिटा सकते हैं।` : "";

  if (!edit && !purge && !changeSlug) return null;
  return (
    <section aria-label="खबर का प्रबंधन" className="my-6 flex flex-col gap-3 border-t border-border-dark pt-4">
      <h2 className="font-heading text-section">खबर का प्रबंधन</h2>
      {error && confirm !== "purge" && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        {edit && !article.deletedAt && <>
          <Button variant="secondary" disabled={disabled || busy} onClick={() => void run(async () => {
            const { data } = await api.post<{ data: { id: Id } }>(`${base}/duplicate`, { expectedVersion: article.version });
            router.push(`/admin/articles/${data.id}`);
          })}>नया मसौदा बनाएँ</Button>
          {unreleased && <Button variant="secondary" disabled={disabled || busy} onClick={() => void preview("trash")}>कूड़ेदान में भेजें</Button>}
        </>}
        {article.deletedAt && edit && <Button variant="secondary" disabled={busy} onClick={() => void run(async () => {
          await write(`${base}/restore`, {});
        })}>कूड़ेदान से वापस लाएँ</Button>}
        {article.deletedAt && purge && <Button variant="danger" disabled={busy} onClick={() => void preview("purge")}>हमेशा के लिए मिटाएँ</Button>}
        {changeSlug && <Button variant="secondary" disabled={disabled || busy} onClick={() => setAsk({
          title: "खबर का लिंक बदलें", text: "पुराना लिंक लोगों को नए लिंक पर भेजेगा।", confirm: "लिंक बदलें",
          field: { label: "लिंक का नया नाम", type: "text", value: article.slug },
          run: (slug) => void run(() => write(`${base}/slug`, { slug })),
        })}>लिंक बदलें</Button>}
      </div>
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
      <ConfirmDialog open={confirm === "trash"} title="कूड़ेदान में भेजें?" text={`इस खबर से जुड़े काम ${references} खबर बाद में वापस लाई जा सकती है।`}
        confirmLabel="कूड़ेदान में भेजें" busy={busy} onClose={() => { if (!busy) setConfirm(null); }} onConfirm={() =>
          void run(() => write(base, {}, "delete"), true)
        } />
      <Dialog open={confirm === "purge"} onOpenChange={(open) => { if (!open && !busy) setConfirm(null); }}>
        <DialogContent title="हमेशा के लिए मिटाएँ?" description={references}>
          {purgeReason ? <Notice tone="warning">{purgeReason}</Notice> : (
            <form className="flex flex-col gap-4" onSubmit={(e) => {
              e.preventDefault();
              if (typed === article.slug) void run(async () => {
                await write(`${base}/purge`, { confirmation: typed });
                router.push("/admin/articles/bin");
              }, true);
            }}>
              <Field label="पुष्टि के लिए लिंक का नाम लिखें" help={article.slug} error={error || undefined}>
                {(p) => <Input {...p} autoComplete="off" required value={typed} onChange={(e) => { setTyped(e.target.value); setError(""); }} />}
              </Field>
              <div className="flex flex-wrap gap-2">
                <DialogClose asChild><Button variant="secondary" disabled={busy}>रहने दें</Button></DialogClose>
                <Button variant="danger" type="submit" disabled={typed !== article.slug} busy={busy}>मिटाएँ</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
