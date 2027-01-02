"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { LoadingState, Notice } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { isActive, runStates } from "@/lib/desk";
import { formatDateTime } from "@/lib/issues";
import { allows } from "@/lib/workflow";
import type { AllowedActions, Id, RunListItem } from "@/types/api";


/** Extraction runs of one READY file: start, watch, cancel, retry, open the proof desk. */
export default function ExtractionRuns({ fileId, actions, reasons, onSettled }: {
  fileId: Id; actions?: AllowedActions; reasons?: Record<string, string>; onSettled?: () => void;
}) {
  const toast = useToast();
  const [runs, setRuns] = useState<RunListItem[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const runner = allows(actions, "extraction.run");
  const prover = allows(actions, "proof.work");
  const visible = runner || prover;

  const load = useCallback(
    () =>
      api.get<{ data: RunListItem[] }>(`/api/edition-files/${fileId}/imports`).then(
        (res) => {
          setRuns(res.data);
          setError("");
        },
        (err) => setError(errorMessage(err, "पेज पढ़ने की स्थिति नहीं मिली।")),
      ),
    [fileId],
  );

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  useEffect(() => {
    if (!runs?.some((r) => isActive(r.state) || r.state === "PREFLIGHT")) return;
    const t = setTimeout(load, 4000);
    return () => clearTimeout(t);
  }, [runs, load]);

  async function act(path: string, done: string, body?: object) {
    setBusy(true);
    try {
      await api.post(path, body);
      toast({ message: done });
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    }
    await load();
    setBusy(false);
  }

  const open = runs?.some((r) => isActive(r.state) || ["PARTIAL", "PAUSED", "BLOCKED", "PREFLIGHT", "NEEDS_EXPORT"].includes(r.state));

  const latest = runs?.[0];
  const runId = latest?.id;
  const state = latest?.state;
  useEffect(() => {
    if (state && !isActive(state) && state !== "PREFLIGHT") onSettled?.();
  }, [runId, state, onSettled]);
  const checking = latest && ["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(latest.state);
  const step = checking ? "Review" : "Read stories from PDF";
  const next = latest?.stories ? latest.stories + "Review stories" : "Open proof desk";
  return (
    <section aria-label="Read stories from PDF" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <p className="font-bold">{step}</p>
        {latest && isActive(latest.state) && <span>{latest.pageCount} of {latest.pagesDone} पेज पढ़े गए।</span>}
        {checking && prover && <Link href={"/admin/imports/" + latest.id} className={buttonClass()}>{next}</Link>}
        {latest?.state === "PAUSED" && runner && <Button busy={busy} onClick={() => act("/api/imports/" + latest.id + "/resume", "काम फिर कतार में है।")}>Resume</Button>}
        {latest?.state === "FAILED" && runner && <Button busy={busy} onClick={() => act("/api/imports/" + latest.id + "/retry", "पेज फिर कतार में हैं।")}>Read page again</Button>}
        {latest?.state === "BLOCKED" && <span>काम अटका है।</span>}
        {runs?.length === 0 && (runner
          ? <Button busy={busy} onClick={() => act(`/api/edition-files/${fileId}/imports`, "पेज पढ़ने का काम कतार में है।")}>Divide into articles</Button>
          : <span>खबरें अभी अलग नहीं की गई हैं।</span>)}
        {!prover && checking && <span>{reasons?.["proof.work"] || "प्रूफ़ डेस्क की अनुमति नहीं है।"}</span>}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {visible && !runs && !error && <LoadingState rows={2} />}
      {visible && runs && <details>
        <summary className="min-h-11 cursor-pointer focus-visible:outline">More options</summary>
      <ul className="flex flex-col gap-3">
        {runs?.map((r) => {
          const [chip, label] = runStates[r.state];
          const canPause = isActive(r.state);
          const canFinish = r.state === "PARTIAL" || r.state === "BLOCKED";
          const canCancel = canPause || canFinish || r.state === "PAUSED";
          return (
            <li key={r.id} className="flex flex-col gap-2 border border-border-dark bg-paper p-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={chip}>{label}</StatusChip>
                <span className="text-meta text-muted">{formatDateTime(r.createdAt)}</span>
              </div>
              <p>
                Pages {r.pagesDone}/{r.pageCount} Read
                {r.failedPages.length > 0 && <strong> · Failed pages {r.failedPages.join(", ")}</strong>}
              </p>
              <p className="text-meta">
                Total {r.counts.total} · Needs review {r.counts.needsReview} · Verified {r.counts.verified} · Removed {r.counts.excluded} · Drafts{" "}
                {r.counts.drafted} · Ads {r.counts.ads} · Uncertain {r.counts.unresolved}
              </p>
              <div className="flex flex-wrap gap-2">
                {prover && r.pageCount > 0 && (
                  <Link href={`/admin/imports/${r.id}`} className={buttonClass()}>
                    Open proof desk<span className="sr-only"> (job {r.id})</span>
                  </Link>
                )}
                {runner && (r.state === "PARTIAL" || r.state === "FAILED") && (
                  <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/retry`, "विफल pages फिर से queue में हैं।")}>
                    Read failed pages again
                  </Button>
                )}
                {runner && r.state === "PAUSED" && (
                  <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/resume`, "पेज पढ़ने का काम फिर कतार में है।")}>
                    Resume
                  </Button>
                )}
              </div>
              {runner && canCancel && (
                <details>
                  <summary className="min-h-11 cursor-pointer focus-visible:outline">More options</summary>
                  <div className="flex flex-wrap gap-2">
                    {canPause && (
                      <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/pause`, "पेज पढ़ने का काम रोक दिया।")}>
                        Pause
                      </Button>
                    )}
                    {canFinish && (
                      <Button variant="secondary" disabled={busy} onClick={() => setAsk({
                        title: "Finish manually",
                        text: "बचे पेज से खबरें हाथ से जोड़ सकते हैं।",
                        confirm: "Finish manually",
                        field: { label: "Reason", type: "text" },
                        run: (reason) => act(`/api/imports/${r.id}/manual`, "काम जाँच के लिए भेज दिया।", { reason }),
                      })}>Finish manually</Button>
                    )}
                    <Button variant="danger" disabled={busy} onClick={() => setAsk({
                      title: "Cancel page reading",
                      text: "रद्द करने के बाद इसके हिस्से बदले नहीं जा सकेंगे।",
                      confirm: "Cancel",
                      run: () => act(`/api/imports/${r.id}/cancel`, "काम रद्द हो गया।"),
                    })}>Cancel</Button>
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {runner && runs && !open && (
        <Button className="self-start" variant="secondary" busy={busy} onClick={() => act(`/api/edition-files/${fileId}/imports`, "पेज पढ़ने का काम कतार में है।")}>
          Read stories again
        </Button>
      )}
      </details>}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </section>
  );
}
