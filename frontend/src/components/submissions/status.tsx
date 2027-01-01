"use client";

import { useRef, useState, type FormEvent } from "react";
import ConfirmDialog from "@/components/admin/confirm-dialog";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { states, type PublicStatus } from "@/lib/submissions";

type Action = "lookup" | "reply" | "withdraw";
const closingLabels = new Set<string>([states.SPAM, states.DUPLICATE, states.WITHDRAWN, states.REJECTED, states.CONVERTED, states.RESOLVED]);

export default function Status() {
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<PublicStatus>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<Action>();
  const [ask, setAsk] = useState(false);
  const [problems, setProblems] = useState<{ reference?: string; code?: string; text?: string }>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const result = useRef<HTMLElement>(null);
  const draftKey = `azt:submission-reply:${reference.trim().toUpperCase()}`;

  async function run(action: Action, event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (action === "lookup") {
      const next = {
        reference: reference.trim() ? undefined : "Enter your reference number.",
        code: code.trim() ? undefined : "Enter your private code.",
      };
      setProblems(next);
      if (next.reference || next.code) return;
      setStatus(undefined);
    }
    if (action === "reply" && !text.trim()) return setProblems({ text: "Write a reply." });
    setProblems({});
    setError("");
    setSuccess("");
    setBusy(action);
    try {
      const { data } = await api.post<{ data: PublicStatus }>(`/api/submissions/${action}`, {
        reference, code, ...(action === "reply" ? { text } : {}),
      }, { anonymous: true, stay: true });
      setStatus(data);
      if (action !== "lookup") {
        try { sessionStorage.removeItem(draftKey); } catch {}
        setText("");
      }
      if (action === "reply") {
        setSuccess("Your reply has been saved.");
      } else if (action === "withdraw") {
        setAsk(false);
        setSuccess("Your submission has been withdrawn.");
      } else {
        try { setText(sessionStorage.getItem(draftKey) ?? ""); } catch {}
        requestAnimationFrame(() => result.current?.focus());
      }
    } catch (err) {
      if (errorStatus(err) === 404) setProblems({ code: "Check your reference number and private code." });
      setAsk(false);
      setError(errorMessage(err, "Request could not be completed. Please try again."));
    } finally {
      setBusy(undefined);
    }
  }

  const reset = () => {
    setStatus(undefined);
    setText("");
    setError("");
    setSuccess("");
    setProblems({});
  };

  return <div className="grid gap-6">
    <form className="grid gap-4" onSubmit={(e) => run("lookup", e)} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Reference number" error={problems.reference}>{(p) => <Input {...p} autoCapitalize="characters" dir="ltr"
          value={reference} maxLength={40} disabled={!!busy} onChange={(e) => { reset(); setReference(e.target.value); }} />}</Field>
        <Field label="Private code" error={problems.code}>{(p) => <Input {...p} autoComplete="off" spellCheck={false} dir="ltr"
          value={code} maxLength={100} disabled={!!busy} onChange={(e) => { reset(); setCode(e.target.value); }} />}</Field>
      </div>
      <Button type="submit" busy={busy === "lookup"} disabled={!!busy}>Check status</Button>
    </form>
    {error && <Notice tone="error">{error}</Notice>}
    {success && <Notice tone="success">{success}</Notice>}
    {status && <section ref={result} tabIndex={-1} className="grid gap-4 border-t-2 border-charcoal pt-4" aria-label="Submission status">
      <h2 className="font-heading text-section">{status.state}</h2>
      {status.messages.length ? <ol className="grid gap-3">
        {status.messages.map((message, index) => <li key={index} className="border border-border-dark bg-paper p-4">
          <p className="text-meta font-bold">{message.direction === "TO_SENDER" ? "Editorial team" : "Your reply"}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{message.text}</p>
        </li>)}
      </ol> : <p className="text-muted">No replies yet.</p>}
      {!closingLabels.has(status.state) && <>
        <form className="grid gap-3" onSubmit={(e) => run("reply", e)} noValidate>
          <Field label="Write your reply" error={problems.text}>{(p) => <Textarea {...p} rows={4} value={text} maxLength={4000}
            disabled={!!busy} onChange={(e) => {
              setText(e.target.value);
              try { sessionStorage.setItem(draftKey, e.target.value); } catch {}
            }} />}</Field>
          <Button type="submit" busy={busy === "reply"} disabled={!!busy} className="justify-self-start">Send reply</Button>
        </form>
        <Button variant="danger" disabled={!!busy} onClick={() => setAsk(true)} className="justify-self-start">Withdraw submission</Button>
      </>}
    </section>}
    <ConfirmDialog open={ask} title="Withdraw submission" text="Confirm to close the review of this submission."
      confirmLabel="Withdraw" busy={busy === "withdraw"} onClose={() => setAsk(false)} onConfirm={() => void run("withdraw")} />
  </div>;
}
