"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmptyState, LoadingState, Notice } from "@/components/azt/messages";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/use-unsaved";

export default function RecoverForm() {
  const token = useRef<string | undefined>(undefined);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "done">("loading");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (token.current === undefined) {
      const { hash, pathname, search } = window.location;
      token.current = hash.slice(1);
      if (hash) window.history.replaceState(window.history.state, "", pathname + search);
    }
    void Promise.resolve().then(() => setState(/^[A-Za-z0-9_-]{43}$/.test(token.current ?? "") ? "ready" : "missing"));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !token.current) return;
    setError("");
    const issue = password.length < 12 ? "Enter at least 12 characters."
      : new TextEncoder().encode(password).length > 72 ? "Enter a slightly shorter password." : "";
    setFieldError(issue);
    if (issue) return focusFirstInvalid();
    setBusy(true);
    try {
      await api.post("/api/auth/recovery", { token: token.current, password }, { anonymous: true });
      token.current = "";
      setPassword("");
      setState("done");
    } catch (failure) {
      if (errorStatus(failure) === 404) {
        token.current = "";
        setPassword("");
        setState("missing");
      } else setError(errorMessage(failure, "Could not change password. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return <LoadingState />;
  if (state === "missing") return <EmptyState title="Link does not work" text="Ask an administrator for a new link." />;
  if (state === "done") return <Notice tone="success" action={<Link href="/login" className={buttonClass()}>Sign in</Link>}>Password changed.</Notice>;
  return <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
    <Field label="New password" help="At least 12 characters" error={fieldError || undefined}>
      {(props) => <Input {...props} type="password" autoComplete="new-password" required value={password}
        onChange={(event) => { setPassword(event.target.value); setFieldError(""); }} />}
    </Field>
    {error && <Notice tone="error">{error}</Notice>}
    <Button type="submit" busy={busy}>Change password</Button>
  </form>;
}
