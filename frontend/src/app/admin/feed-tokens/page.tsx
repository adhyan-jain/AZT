"use client";

import { useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/azt/messages";
import { DataTable, ErrorState, PageHeader } from "@/components/admin/page-parts";
import { dateText, State } from "@/components/admin/operations-ui";
import { Choice, fieldErrors, Line, useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api, ApiError, errorMessage } from "@/lib/api";

const path = "/api/admin/feed-tokens";
const scopes = { BOTH: "Stories and issues", STORIES: "Stories only", ISSUES: "Issues only" };
type Token = { id: number; label: string; scope: keyof typeof scopes; createdAt: string; revokedAt: string | null };

export default function FeedTokensPage() {
  const request = useDesk<Token[]>(path);
  const createButton = useRef<HTMLButtonElement>(null);
  const revokeButton = useRef<HTMLButtonElement>(null);
  const createAttempt = useRef<{ label: string; scope: FormDataEntryValue | null; key: string } | null>(null);
  const [secret, setSecret] = useState("");
  const [selected, setSelected] = useState<Token>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [success, setSuccess] = useState("");
  const fields = fieldErrors(error);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const label = String(values.get("label")).trim();
    const scope = values.get("scope");
    if (createAttempt.current?.label !== label || createAttempt.current.scope !== scope) {
      createAttempt.current = { label, scope, key: crypto.randomUUID() };
    }
    setBusy(true);
    setError(undefined);
    setSuccess("");
    try {
      const { data } = await api.post<{ data: Token & { token: string } }>(
        path, { label, scope }, { stay: true, idempotencyKey: createAttempt.current.key },
      );
      setSecret(data.token);
      form.reset();
      createAttempt.current = null;
      request.reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        createAttempt.current = null;
        request.reload();
      }
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!selected) return;
    setBusy(true);
    setError(undefined);
    setSuccess("");
    try {
      await api.delete(`${path}/${selected.id}`, undefined, { stay: true, idempotencyKey: crypto.randomUUID() });
      setSelected(undefined);
      setSuccess("टोकन बंद हो गया।");
      request.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeader title="Feed tokens" />
    {request.error instanceof ApiError && (request.error.details as { requires?: string } | undefined)?.requires === "reauth"
      ? <ErrorState message="फ़ीड टोकन देखने के लिए अपनी पहचान की पुष्टि करें।" onRetry={request.reload} />
      : <State request={request}>{(rows) => <div className="space-y-5">
      <form className="max-w-lg space-y-3" onSubmit={create}>
        {error != null && !selected && <Notice tone="error">{error instanceof ApiError && error.status === 409
          ? "टोकन पहले ही बन गया है। अगर वह आपके पास नहीं है, तो उसे सूची में बंद करें और नया बनाएँ।"
          : errorMessage(error, "टोकन नहीं मिला। फिर कोशिश करें।")}</Notice>}
        {success && <Notice tone="success">{success}</Notice>}
        <Line label="Token name" name="label" required maxLength={80} error={fields.label} disabled={busy} />
        <Choice label="Feed access" name="scope" error={fields.scope} disabled={busy}
          options={Object.entries(scopes).map(([value, label]) => ({ value, label }))} />
        <Button ref={createButton} type="submit" busy={busy}>Create token</Button>
      </form>
      <DataTable rows={rows} rowKey={(row) => row.id} caption="Feed tokens"
        empty={{ title: "No tokens yet" }} columns={[
          { label: "Name", cell: (row) => row.label },
          { label: "Feed access", cell: (row) => scopes[row.scope] },
          { label: "Created", cell: (row) => dateText(row.createdAt) },
          { label: "Status", cell: (row) => row.revokedAt ? "Inactive" : "Active" },
          { label: "Options", cell: (row) => !row.revokedAt && <details>
            <summary className="min-h-11 cursor-pointer py-2">More options</summary>
            <Button variant="secondary" onClick={(event) => { revokeButton.current = event.currentTarget; setError(undefined); setSelected(row); }}>Revoke token</Button>
          </details> },
        ]} />
    </div>}</State>}
    <Dialog open={!!secret} onOpenChange={(open) => { if (!open) setSecret(""); }}>
      {secret && <DialogContent title="Feed token" onCloseAutoFocus={(event) => {
        event.preventDefault();
        createButton.current?.focus();
      }}>
        <Notice tone="success">टोकन बन गया। इसे अभी सुरक्षित जगह पर लिख लें। यह फिर नहीं दिखेगा।</Notice>
        <Line label="New token" value={secret} readOnly onFocus={(event) => event.currentTarget.select()} />
        <Button onClick={() => setSecret("")}>Done</Button>
      </DialogContent>}
    </Dialog>
    <Dialog open={!!selected} onOpenChange={(open) => { if (!open && !busy) { setSelected(undefined); setError(undefined); } }}>
      {selected && <DialogContent title="Revoke token" closeDisabled={busy} onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (revokeButton.current?.isConnected) revokeButton.current.focus();
        else createButton.current?.focus();
      }}>
        <p>“{selected.label}” से फ़ीड पढ़ने की अनुमति तुरंत बंद हो जाएगी।</p>
        {error != null && <Notice tone="error">{errorMessage(error, "टोकन बंद नहीं हुआ। फिर कोशिश करें।")}</Notice>}
        <Button busy={busy} onClick={() => void revoke()}>Revoke token</Button>
      </DialogContent>}
    </Dialog>
  </>;
}
