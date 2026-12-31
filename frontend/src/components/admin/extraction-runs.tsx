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
  const step = checking ? "जाँच" : "खबरें निकालना";
  const next = latest?.stories ? latest.stories + " खबरें जाँचें" : "प्रूफ़ डेस्क खोलें";
  return (
    <section aria-label="खबरें निकालना" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <p className="font-bold">{step}</p>
        {latest && isActive(latest.state) && <span>{latest.pageCount} में से {latest.pagesDone} पेज पढ़े गए।</span>}
        {checking && prover && <Link href={"/admin/imports/" + latest.id} className={buttonClass()}>{next}</Link>}
        {latest?.state === "PAUSED" && runner && <Button busy={busy} onClick={() => act("/api/imports/" + latest.id + "/resume", "काम फिर कतार में है।")}>आगे बढ़ाएँ</Button>}
        {latest?.state === "FAILED" && runner && <Button busy={busy} onClick={() => act("/api/imports/" + latest.id + "/retry", "पेज फिर कतार में हैं।")}>पेज फिर पढ़ें</Button>}
        {latest?.state === "BLOCKED" && <span>काम अटका है।</span>}
        {runs?.length === 0 && <span>अभी खबरें निकालने का काम नहीं मिला।</span>}
        {!prover && checking && <span>{reasons?.["proof.work"] || "प्रूफ़ डेस्क की अनुमति नहीं है।"}</span>}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {visible && !runs && !error && <LoadingState rows={2} />}
      {visible && runs && <details>
        <summary className="min-h-11 cursor-pointer focus-visible:outline">और विकल्प</summary>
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
                पन्ने: {r.pagesDone}/{r.pageCount} पढ़े गए
                {r.failedPages.length > 0 && <strong> · विफल पन्ने: {r.failedPages.join(", ")}</strong>}
              </p>
              <p className="text-meta">
                कुल {r.counts.total} · जाँच बाकी {r.counts.needsReview} · सत्यापित {r.counts.verified} · हटाए {r.counts.excluded} · ड्राफ़्ट{" "}
                {r.counts.drafted} · विज्ञापन {r.counts.ads} · तय नहीं {r.counts.unresolved}
              </p>
              <div className="flex flex-wrap gap-2">
                {prover && r.pageCount > 0 && (
                  <Link href={`/admin/imports/${r.id}`} className={buttonClass()}>
                    प्रूफ़ डेस्क खोलें<span className="sr-only"> (काम {r.id})</span>
                  </Link>
                )}
                {runner && (r.state === "PARTIAL" || r.state === "FAILED") && (
                  <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/retry`, "विफल पन्ने दोबारा कतार में हैं")}>
                    विफल पन्ने दोबारा पढ़ें
                  </Button>
                )}
                {runner && r.state === "PAUSED" && (
                  <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/resume`, "पेज पढ़ने का काम फिर कतार में है।")}>
                    आगे बढ़ाएँ
                  </Button>
                )}
              </div>
              {runner && canCancel && (
                <details>
                  <summary className="min-h-11 cursor-pointer focus-visible:outline">और विकल्प</summary>
                  <div className="flex flex-wrap gap-2">
                    {canPause && (
                      <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/pause`, "पेज पढ़ने का काम रोक दिया।")}>
                        रोकें
                      </Button>
                    )}
                    {canFinish && (
                      <Button variant="secondary" disabled={busy} onClick={() => setAsk({
                        title: "मिले हुए हिस्सों की जाँच करें",
                        text: "बचे पेज से खबरें हाथ से जोड़ सकते हैं।",
                        confirm: "जाँच के लिए भेजें",
                        field: { label: "कारण", type: "text" },
                        run: (reason) => act(`/api/imports/${r.id}/manual`, "काम जाँच के लिए भेज दिया।", { reason }),
                      })}>हाथ से पूरा करें</Button>
                    )}
                    <Button variant="danger" disabled={busy} onClick={() => setAsk({
                      title: "पेज पढ़ने का काम रद्द करें?",
                      text: "रद्द करने के बाद इसके हिस्से बदले नहीं जा सकेंगे।",
                      confirm: "रद्द करें",
                      run: () => act(`/api/imports/${r.id}/cancel`, "काम रद्द हो गया।"),
                    })}>रद्द करें</Button>
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {runner && runs && !open && (
        <Button className="self-start" variant="secondary" busy={busy} onClick={() => act(`/api/edition-files/${fileId}/imports`, "पेज पढ़ने का काम कतार में है।")}>
          फिर से निकालें
        </Button>
      )}
      </details>}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </section>
  );
}
