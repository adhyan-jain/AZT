"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { hashFile, MAX_PDF } from "@/lib/upload";
import type { EditionFile, FileIssue, Id } from "@/types/api";

type Phase = "idle" | "hashing" | "sending" | "paused" | "stopped" | "checking" | "rejected" | "ready";

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Survives the client-side move from the new-issue form to the issue page. */
let handedOver: File | null = null;
export const handOver = (file: File) => {
  handedOver = file;
};

export default function FileUpload({ editionId, current, onDone }: { editionId: Id; current?: EditionFile; onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>(current?.state === "CHECKING" ? "checking" : current?.state === "REJECTED" ? "rejected" : "idle");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(current?.size ?? 0);
  const [issues, setIssues] = useState<FileIssue[]>(current?.issues ?? []);
  const [error, setError] = useState("");
  const [fileId, setFileId] = useState<Id | undefined>(current?.id);
  const file = useRef<File | null>(null);
  const stop = useRef<AbortController | null>(null);

  const check = useCallback(
    async (id: Id, signal: AbortSignal) => {
      setPhase("checking");
      for (;;) {
        const { data } = await api.get<{ data: EditionFile }>(`/api/edition-files/${id}`, { signal });
        setIssues(data.issues ?? []);
        setDone(data.progress ?? 0);
        if (data.state === "READY") {
          setPhase("ready");
          return onDone();
        }
        if (data.state === "REJECTED") return setPhase("rejected");
        await wait(2000);
        signal.throwIfAborted();
      }
    },
    [onDone],
  );

  const run = useCallback(
    async (chosen: File) => {
      stop.current?.abort();
      const { signal } = (stop.current = new AbortController());
      file.current = chosen;
      setError("");
      setIssues([]);
      setTotal(chosen.size);
      try {
        setPhase("hashing");
        setDone(0);
        const digest = await hashFile(chosen, setDone, signal);
        const { data } = await api.post<{ data: { fileId: Id; partSize: number; uploadedParts: EditionFile["uploadedParts"]; state?: string } }>(
          `/api/editions/${editionId}/files`,
          { name: chosen.name, size: chosen.size, sha256: digest },
          { signal },
        );
        setFileId(data.fileId);
        const have = new Set((data.uploadedParts ?? []).map((p) => (typeof p === "number" ? p : p.partNumber)));
        const count = Math.ceil(chosen.size / data.partSize);
        const bytes = (n: number) => Math.min(data.partSize, chosen.size - (n - 1) * data.partSize);
        let sent = [...have].reduce((sum, n) => sum + bytes(n), 0);
        setPhase("sending");
        setDone(sent);
        // The same file may already be past uploading.
        const known = data.state && data.state !== "UPLOADING";
        for (let n = 1; n <= count && !known; n++) {
          if (have.has(n)) continue;
          const part = chosen.slice((n - 1) * data.partSize, n * data.partSize);
          for (let attempt = 1; ; attempt++) {
            try {
              await api.put(`/api/edition-files/${data.fileId}/parts/${n}`, part, { signal, stay: true });
              break;
            } catch (err) {
              const status = errorStatus(err);
              if (signal.aborted || attempt === 3 || (status && status < 500 && status !== 429)) throw err;
              await wait(attempt * 1500);
            }
          }
          sent += bytes(n);
          setDone(sent);
        }
        if (!known) await api.post(`/api/edition-files/${data.fileId}/complete`, undefined, { signal });
        await check(data.fileId, signal);
      } catch (err) {
        if (signal.aborted) return;
        setError(errorMessage(err, "इंटरनेट देखकर वहीं से आगे बढ़ाएँ।"));
        setPhase("stopped");
      }
    },
    [editionId, check],
  );

  useEffect(() => {
    const id = current?.state === "CHECKING" ? current.id : null;
    const pending = handedOver;
    handedOver = null;
    void Promise.resolve().then(() => {
      if (pending) return run(pending);
      if (id == null) return;
      const { signal } = (stop.current = new AbortController());
      return check(id, signal).catch((err) => {
        if (!signal.aborted) setError(errorMessage(err, "जाँच की स्थिति नहीं मिली।"));
      });
    });
    return () => stop.current?.abort();
    // Only on first show; later changes come from the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = phase === "hashing" || phase === "sending";
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function act(path: "cancel" | "retry") {
    stop.current?.abort();
    setError("");
    try {
      await api.post(`/api/edition-files/${fileId}/${path}`);
      if (path === "cancel") {
        setFileId(undefined);
        file.current = null;
        setPhase("idle");
        onDone();
      } else {
        const { signal } = (stop.current = new AbortController());
        await check(fileId!, signal);
      }
    } catch (err) {
      setError(errorMessage(err, "यह काम नहीं हो सका।"));
    }
  }

  const choose = (
    <Field
      label={current?.state === "UPLOADING" && phase === "idle" ? "वही PDF दोबारा चुनें" : "अख़बार की PDF"}
      help={current?.state === "UPLOADING" && phase === "idle" ? `"${current.name}" का अपलोड अधूरा है। वही फ़ाइल चुनने पर वहीं से आगे बढ़ेगा।` : "500 MB तक। पूरा होने तक यह पेज खुला रखें।"}
    >
      {(p) => (
        <Input
          {...p}
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (!chosen) return;
            if (chosen.size > MAX_PDF || !/\.pdf$/i.test(chosen.name)) return setError("500 MB तक की PDF चुनें।");
            void run(chosen);
          }}
        />
      )}
    </Field>
  );

  const label = { hashing: "फ़ाइल पढ़ी जा रही है", sending: "अपलोड हो रहा है", paused: "रुका हुआ है", stopped: "अपलोड रुक गया", checking: "पन्ने बनाए और जाँचे जा रहे हैं" }[phase as string];
  const percent = phase === "checking" ? Math.round(done) : total ? Math.round((done / total) * 100) : 0;

  return (
    <section aria-label="PDF अपलोड" className="flex flex-col gap-3 border border-border bg-paper p-4">
      {label && (
        <>
          <p role="status" className="font-bold">
            {label}
            {phase !== "checking" && total > 0 && `: ${mb(total)} में से ${mb(done)}`}
          </p>
          <progress className="h-3 w-full accent-newspaper-red" max={100} value={percent} aria-label={label} />
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {phase === "rejected" && <Notice tone="error">यह फ़ाइल जाँच में अटक गई। नीचे कारण देखें।</Notice>}
      {phase === "ready" && <Notice tone="success">फ़ाइल तैयार है।</Notice>}
      {issues.length > 0 && (
        <ul aria-label="पन्नों की दिक्कतें" className="divide-y divide-border border-y border-border">
          {issues.map((i, n) => (
            <li key={n} className="py-2">
              <span className="font-bold">{i.page ? `पृष्ठ ${i.page}: ` : ""}</span>
              {i.messageHi || i.message}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        {busy && (
          <Button
            variant="secondary"
            onClick={() => {
              stop.current?.abort();
              setPhase("paused");
            }}
          >
            रोकें
          </Button>
        )}
        {(phase === "paused" || phase === "stopped") && file.current && <Button onClick={() => run(file.current!)}>वहीं से आगे बढ़ाएँ</Button>}
        {phase === "rejected" && <Button onClick={() => act("retry")}>दोबारा जाँचें</Button>}
        {fileId != null && (busy || phase === "paused" || phase === "stopped" || (phase === "idle" && current?.state === "UPLOADING")) && (
          <Button variant="text" onClick={() => act("cancel")}>
            अपलोड रद्द करें
          </Button>
        )}
      </div>
      {(phase === "idle" || phase === "stopped" || phase === "rejected" || phase === "ready") && choose}
    </section>
  );
}
