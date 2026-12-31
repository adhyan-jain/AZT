"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { hashFile, INTAKE_ACCEPT, intakeError, intakeKind, type IntakeMetadata } from "@/lib/upload";
import type { EditionFile, FileIssue, Id } from "@/types/api";

type Phase = "idle" | "hashing" | "sending" | "paused" | "stopped" | "checking" | "rejected" | "ready";

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Survives the client-side move from the new-issue form to the issue page. */
let handedOver: { files: File[]; metadata?: IntakeMetadata } | null = null;
export const handOver = (files: File[], metadata?: IntakeMetadata) => {
  handedOver = { files, metadata };
};

export default function FileUpload({ editionId, current, exportForId, onDone, onChecking }: {
  editionId: Id; current?: EditionFile; exportForId?: Id; onDone: () => void; onChecking?: (file: EditionFile) => void;
}) {
  const [phase, setPhase] = useState<Phase>(current?.state === "CHECKING" ? "checking" : current?.state === "REJECTED" ? "rejected" :
    current?.state === "INTERRUPTED" ? "paused" : current?.state === "READY" ? "ready" : "idle");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(current?.size ?? 0);
  const [issues, setIssues] = useState<FileIssue[]>(current?.issues ?? []);
  const [error, setError] = useState("");
  const [fileId, setFileId] = useState<Id | undefined>(current?.id);
  const [scan, setScan] = useState(current?.scanStatus);
  const [choiceError, setChoiceError] = useState("");
  const batch = useRef<{ files: File[]; exportForId?: Id; metadata?: IntakeMetadata }>({ files: [], exportForId });
  const stop = useRef<AbortController | null>(null);

  const check = useCallback(
    async (id: Id, signal: AbortSignal) => {
      setPhase("checking");
      for (;;) {
        const { data } = await api.get<{ data: EditionFile }>(`/api/edition-files/${id}`, { signal });
        setIssues(data.issues ?? []);
        setScan(data.scanStatus);
        setDone(data.progress ?? 0);
        onChecking?.(data);
        if (data.state === "READY" || data.state === "NEEDS_EXPORT" || data.state === "ARCHIVED") return data;
        if (data.state === "REJECTED") {
          setPhase("rejected");
          return data;
        }
        if (data.state === "CANCELLED" || data.state === "REPLACED") throw new Error("फ़ाइल बदल गई है।");
        await wait(2000);
        signal.throwIfAborted();
      }
    },
    [onChecking],
  );

  const run = useCallback(
    async () => {
      stop.current?.abort();
      const { signal } = (stop.current = new AbortController());
      setError("");
      try {
        while (batch.current.files.length) {
          const chosen = batch.current.files[0];
          const kind = intakeKind(chosen.name);
          setIssues([]);
          setScan(null);
          setTotal(chosen.size);
          setFileId(undefined);
          setPhase("hashing");
          setDone(0);
          const digest = await hashFile(chosen, setDone, signal);
          const { data } = await api.post<{ data: { fileId: Id; partSize: number; uploadedParts: EditionFile["uploadedParts"]; state?: string } }>(
            `/api/editions/${editionId}/files`,
            { name: chosen.name, size: chosen.size, sha256: digest,
              ...(kind === "PDF" && batch.current.exportForId ? { exportForId: Number(batch.current.exportForId) } : {}),
              ...(kind === "QUARK" ? { intakeMetadata: batch.current.metadata } : {}),
            },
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
          const checked = await check(data.fileId, signal);
          if (checked.state === "REJECTED") {
            onDone();
            return;
          }
          if (kind === "QUARK") batch.current.exportForId = data.fileId;
          batch.current.files.shift();
        }
        setPhase("ready");
        onDone();
      } catch (err) {
        if (signal.aborted) return;
        setError(errorMessage(err, "इंटरनेट देखकर वहीं से आगे बढ़ाएँ।"));
        setPhase("stopped");
      }
    },
    [editionId, check, onDone],
  );

  function select(files: File[]) {
    const invalid = intakeError(files, exportForId != null);
    setChoiceError(invalid);
    if (invalid) return;
    const order = { TEXT: 0, QUARK: 1, PDF: 2, BUNDLE: 2 };
    batch.current = { files: files.sort((a, b) => order[intakeKind(a.name)] - order[intakeKind(b.name)]), exportForId };
    void run();
  }

  useEffect(() => {
    const id = current?.state === "CHECKING" ? current.id : null;
    const pending = handedOver;
    handedOver = null;
    void Promise.resolve().then(() => {
      if (pending) {
        const order = { TEXT: 0, QUARK: 1, PDF: 2, BUNDLE: 2 };
        batch.current = { ...pending, files: pending.files.sort((a, b) => order[intakeKind(a.name)] - order[intakeKind(b.name)]) };
        return run();
      }
      if (id == null) return;
      const { signal } = (stop.current = new AbortController());
      return check(id, signal).then((state) => {
        if (state.state !== "REJECTED") {
          setPhase("ready");
          onDone();
        }
      }).catch((err) => {
        if (!signal.aborted) {
          setError(errorMessage(err, "जाँच की स्थिति नहीं मिली।"));
          setPhase("stopped");
        }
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

  async function act(path: "cancel" | "retry" | "status") {
    stop.current?.abort();
    setError("");
    try {
      if (path !== "status") await api.post(`/api/edition-files/${fileId}/${path}`);
      if (path === "cancel") {
        setFileId(undefined);
        batch.current.files = [];
        setPhase("idle");
        onDone();
      } else {
        const { signal } = (stop.current = new AbortController());
        const checked = await check(fileId!, signal);
        if (checked.state !== "REJECTED") {
          setPhase("ready");
          onDone();
        }
      }
    } catch (err) {
      setError(errorMessage(err, "यह काम नहीं हो सका।"));
      if (path !== "cancel") setPhase("stopped");
    }
  }

  // The same message on many pages is one line, not one line per page.
  const grouped = new Map<string, number[]>();
  for (const i of issues) {
    const message = i.messageHi || i.message;
    grouped.set(message, [...(grouped.get(message) ?? []), ...(i.page ? [i.page] : [])]);
  }

  const choose = (
    <Field
      label={current && ["UPLOADING", "INTERRUPTED"].includes(current.state) ? "वही फ़ाइल फिर चुनें" : exportForId ? "एक्सपोर्ट की हुई PDF" : "अख़बार की फ़ाइलें"}
      error={choiceError}
      help={current?.state === "UPLOADING" && phase === "idle" ? `"${current.name}" का अपलोड अधूरा है। वही फ़ाइल चुनें।` : exportForId ? "PDF 500 MB तक।" : "PDF और ZIP 500 MB तक। Quark 1.5 GB तक। TXT 5 MB तक।"}
    >
      {(p) => (
        <Input
          {...p}
          type="file"
          accept={exportForId ? ".pdf" : INTAKE_ACCEPT}
          multiple={!exportForId}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) select(files);
            e.target.value = "";
          }}
        />
      )}
    </Field>
  );

  const label = { hashing: "फ़ाइल पढ़ी जा रही है", sending: "अपलोड हो रहा है", paused: "रुका हुआ है", stopped: "अपलोड रुक गया", checking: "पन्ने बनाए और जाँचे जा रहे हैं" }[phase as string];
  const percent = phase === "checking" ? Math.round(done) : total ? Math.round((done / total) * 100) : 0;

  async function pause() {
    stop.current?.abort();
    if (fileId != null && phase === "sending") {
      try {
        await api.post(`/api/edition-files/${fileId}/interrupt`);
      } catch (err) {
        setError(errorMessage(err, "रुकी हुई फ़ाइल की स्थिति नहीं मिली।"));
      }
    }
    setPhase("paused");
  }

  return (
    <section aria-label="फ़ाइल अपलोड" className="flex flex-col gap-3 border border-border bg-paper p-4"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy && phase !== "checking") select(Array.from(e.dataTransfer.files));
      }}>
      {exportForId && <Notice tone="info">Quark फ़ाइल सुरक्षित है। ख़बरें निकालने के लिए QuarkXPress में File &gt; Export &gt; Layout as PDF चुनें। सभी पन्नों की PDF यहाँ डालें।</Notice>}
      {label && !(onChecking && phase === "checking") && (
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
      {scan === "NOT_SCANNED" && <p className="text-meta">मैलवेयर जाँच नहीं हुई।</p>}
      {issues.length > 0 && (
        <ul aria-label="पन्नों की दिक्कतें" className="divide-y divide-border border-y border-border">
          {[...grouped].map(([message, pages]) => (
            <li key={message} className="py-2">
              <span className="font-bold">{pages.length > 6 ? `${pages.length} पृष्ठ: ` : pages.length ? `पृष्ठ ${pages.join(", ")}: ` : ""}</span>
              {message}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        {busy && (
          <Button
            variant="secondary"
            onClick={pause}
          >
            रोकें
          </Button>
        )}
        {(phase === "paused" || phase === "stopped") && batch.current.files.length > 0 && <Button onClick={run}>वहीं से आगे बढ़ाएँ</Button>}
        {phase === "stopped" && fileId != null && batch.current.files.length === 0 &&
          <Button variant="secondary" onClick={() => act("status")}>स्थिति फिर देखें</Button>}
        {phase === "rejected" && <Button onClick={() => act("retry")}>दोबारा जाँचें</Button>}
        {fileId != null && (busy || phase === "paused" || phase === "stopped" || (phase === "idle" && current?.state === "UPLOADING")) && (
          <Button variant="text" onClick={() => act("cancel")}>
            अपलोड रद्द करें
          </Button>
        )}
      </div>
      {(!busy && phase !== "checking") && choose}
    </section>
  );
}
