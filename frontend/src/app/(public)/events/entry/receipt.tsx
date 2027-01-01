"use client";

import { useState, type FormEvent } from "react";
import { TextLink } from "@/components/azt/heading";
import { Notice } from "@/components/azt/messages";
import { EventCheck, Honeypot, photoConsentLabel, resultConsentLabel } from "@/components/events/registration";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { entryStates, eventHref, validateCredentials, type FieldErrors, type Receipt } from "@/lib/events";

export default function EntryClient() {
  const [credentials, setCredentials] = useState({ reference: "", code: "", website: "" });
  const [receipt, setReceipt] = useState<Receipt>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);

  async function send(action: "lookup" | "withdraw" | "consent", data: unknown) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data: updated } = await api.post<{ data: Receipt }>(`/api/entries/${action}`, data);
      setReceipt(updated);
      setConfirm(false);
      setMessage(action === "lookup" ? "Registration found" : action === "withdraw" ? "Registration withdrawn" : "Consent saved");
    } catch (err) {
      setError(errorMessage(err, "Could not load details. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function lookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const validation = validateCredentials(credentials.reference, credentials.code);
    setErrors(validation);
    if (Object.keys(validation).length) return;
    const input = { ...credentials, website: String(new FormData(e.currentTarget).get("website") ?? "") };
    setCredentials(input);
    void send("lookup", input);
  }

  return (
    <div className="grid max-w-xl gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {message && <Notice tone="success">{message}</Notice>}
      {!receipt ? (
        <form onSubmit={lookup} noValidate className="grid gap-4">
          <Honeypot />
          <Field label="Registration reference" error={errors.reference}>
            {(p) => <Input {...p} name="reference" autoCapitalize="characters" autoComplete="off" required maxLength={80}
              value={credentials.reference} onChange={(e) => setCredentials({ ...credentials, reference: e.target.value })} />}
          </Field>
          <Field label="Private code" error={errors.code}>
            {(p) => <Input {...p} name="code" type="password" required maxLength={100} autoComplete="off"
              value={credentials.code} onChange={(e) => setCredentials({ ...credentials, code: e.target.value })} />}
          </Field>
          <Button type="submit" busy={busy} className="justify-self-start">View registration</Button>
        </form>
      ) : (
        <div className="space-y-4">
          <TextLink href={eventHref(receipt.event.slug)}>{receipt.event.title}</TextLink>
          <p>Status <strong>{entryStates[receipt.state]}</strong></p>
          {receipt.state !== "WITHDRAWN" && (
            <form className="space-y-3" onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              void send("consent", {
                ...credentials, publishResultConsent: fields.has("result"), publishPhotoConsent: fields.has("photo"),
              });
            }}>
              <fieldset className="border border-border p-3">
                <legend className="px-1 font-semibold">Publication consent</legend>
                <EventCheck name="result" defaultChecked={receipt.publishResultConsent}>{resultConsentLabel}</EventCheck>
                <EventCheck name="photo" defaultChecked={receipt.publishPhotoConsent}>{photoConsentLabel}</EventCheck>
              </fieldset>
              <Button type="submit" busy={busy}>Save consent</Button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            {receipt.canWithdraw && !confirm && <Button variant="danger" disabled={busy} onClick={() => setConfirm(true)}>Withdraw registration</Button>}
            {confirm && (
              <div className="w-full space-y-2">
                <p>Withdraw registration and publication consent?</p>
                <div className="flex gap-2">
                  <Button variant="danger" busy={busy} onClick={() => send("withdraw", credentials)}>Yes, withdraw</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>Keep it</Button>
                </div>
              </div>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => {
              setReceipt(undefined); setCredentials({ reference: "", code: "", website: "" }); setMessage(""); setError("");
            }}>View another registration</Button>
          </div>
        </div>
      )}
    </div>
  );
}
