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
import { usePermissions } from "@/lib/use-permissions";
import type { Id, RunListItem } from "@/types/api";

const when = new Intl.DateTimeFormat("hi-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** Extraction runs of one READY file: start, watch, cancel, retry, open the proof desk. */
export default function ExtractionRuns({ fileId }: { fileId: Id }) {
  const can = usePermissions();
  const toast = useToast();
  const [runs, setRuns] = useState<RunListItem[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const runner = can("extraction.run");
  const prover = can("proof.work");
  const visible = runner || prover;

  const load = useCallback(
    () =>
      api.get<{ data: RunListItem[] }>(`/api/edition-files/${fileId}/imports`).then(
        (res) => {
          setRuns(res.data);
          setError("");
        },
        (err) => setError(errorMessage(err, "निष्कर्षण की सूची लोड नहीं हुई।")),
      ),
    [fileId],
  );

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  useEffect(() => {
    if (!runs?.some((r) => isActive(r.state))) return;
    const t = setTimeout(load, 4000);
    return () => clearTimeout(t);
  }, [runs, load]);

  if (!visible) return null;

  async function act(path: string, done: string) {
    setBusy(true);
    try {
      await api.post(path);
      toast({ message: done });
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    }
    await load();
    setBusy(false);
  }

  const open = runs?.some((r) => isActive(r.state) || r.state === "PARTIAL");

  return (
    <section aria-labelledby="extraction" className="flex flex-col gap-3 border-t-2 border-charcoal pt-3">
      <h2 id="extraction" className="font-heading text-section">
        पन्नों से खबरें निकालें
      </h2>
      {error && <Notice tone="error">{error}</Notice>}
      {!runs && !error && <LoadingState rows={2} />}
      {runs?.length === 0 && <p className="text-muted">इस फ़ाइल पर अभी निष्कर्षण नहीं चला है।</p>}
      <ul className="flex flex-col gap-3">
        {runs?.map((r) => {
          const [chip, label] = runStates[r.state];
          return (
            <li key={r.id} className="flex flex-col gap-2 border border-border-dark bg-paper p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold">निष्कर्षण {r.id}</h3>
                <StatusChip status={chip}>{label}</StatusChip>
                <span className="text-meta text-muted">{when.format(new Date(r.createdAt))}</span>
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
                {prover && (
                  <Link href={`/admin/imports/${r.id}`} className={buttonClass()}>
                    प्रूफ़ डेस्क खोलें<span className="sr-only"> (निष्कर्षण {r.id})</span>
                  </Link>
                )}
                {runner && (r.state === "PARTIAL" || r.state === "FAILED") && (
                  <Button variant="secondary" disabled={busy} onClick={() => act(`/api/imports/${r.id}/retry`, "विफल पन्ने दोबारा कतार में हैं")}>
                    विफल पन्ने दोबारा पढ़ें
                  </Button>
                )}
                {runner && (isActive(r.state) || r.state === "PARTIAL") && (
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      setAsk({
                        title: "निष्कर्षण रद्द करें?",
                        text: "रद्द करने के बाद इसके हिस्से बदले नहीं जा सकेंगे।",
                        confirm: "रद्द करें",
                        run: () => void act(`/api/imports/${r.id}/cancel`, "निष्कर्षण रद्द हुआ"),
                      })
                    }
                  >
                    रद्द करें
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {runner && runs && !open && (
        <Button className="self-start" variant="secondary" busy={busy} onClick={() => act(`/api/edition-files/${fileId}/imports`, "निष्कर्षण कतार में है")}>
          निष्कर्षण शुरू करें
        </Button>
      )}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </section>
  );
}
