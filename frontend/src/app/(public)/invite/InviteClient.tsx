"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EmptyState, LoadingState, Notice } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { owesMfa, useAuth } from "@/lib/auth";
import { sessionAccess } from "@/lib/auth-access";
import { afterLogin, loginPath } from "@/lib/next-path";
import { formatDateTime } from "@/lib/issues";
import { focusFirstInvalid } from "@/lib/use-unsaved";

type Invitation = { email: string; roleLabelHi: string; expiresAt: string; hasAccount: boolean };
type State = { kind: "loading" | "missing" | "error" } | { kind: "ready"; invitation: Invitation };

export default function InviteClient({ next }: { next: string | null }) {
  const router = useRouter();
  const { acceptInvitation } = useAuth();
  const token = useRef<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    if (token.current === undefined) {
      const { hash, pathname, search } = window.location;
      token.current = hash.slice(1);
      if (hash) window.history.replaceState(null, "", pathname + search);
    }
    const value = token.current;
    const controller = new AbortController();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      if (!/^[A-Za-z0-9_-]+$/.test(value)) {
        setState({ kind: "missing" });
        return;
      }
      try {
        const { data } = await api.get<{ data: Invitation }>(`/api/auth/invitations/${encodeURIComponent(value)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setState({ kind: "ready", invitation: data });
      } catch (err) {
        if (!controller.signal.aborted) setState({ kind: errorStatus(err) === 404 ? "missing" : "error" });
      }
    });
    return () => controller.abort();
  }, [attempt]);

  if (state.kind === "loading") return <LoadingState />;
  if (state.kind === "error") return <LoadError message="Could not open invitation." onRetry={() => {
    setState({ kind: "loading" });
    setAttempt((count) => count + 1);
  }} />;
  if (state.kind !== "ready") return (
    <EmptyState title="Invitation not found" text="Ask the person who invited you to send a new link.">
      <Button asChild><Link href="/login">Log in</Link></Button>
    </EmptyState>
  );

  const { invitation } = state;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !token.current) return;
    const message = invitation.hasAccount
      ? (!password ? "Enter your account password." : "")
      : (password.length < 12 ? "Choose a password of at least 12 characters." : "");
    setPasswordError(message);
    setError("");
    if (message) return void focusFirstInvalid();
    setBusy(true);
    try {
      const session = await acceptInvitation({
        token: token.current,
        password,
        ...(!invitation.hasAccount && name.trim() ? { name: name.trim() } : {}),
      });
      token.current = "";
      setPassword("");
      const staff = sessionAccess(session.user.role, session.access).staff;
      router.replace(owesMfa(session.mfa) ? loginPath("/login/mfa", "/admin") : afterLogin(next, staff));
    } catch (err) {
      if (errorStatus(err) === 404) {
        token.current = "";
        setPassword("");
        setState({ kind: "missing" });
      } else setError(errorMessage(err, "Could not accept invitation. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <p className="break-all">Email <strong>{invitation.email}</strong></p>
      <p>Role <strong>{invitation.roleLabelHi}</strong></p>
      <p>Expires {formatDateTime(invitation.expiresAt)}</p>
      {error && <Notice tone="error">{error}</Notice>}
      {!invitation.hasAccount && (
        <Field label="Name (optional)">
          {(props) => <Input {...props} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />}
        </Field>
      )}
      <Field label={invitation.hasAccount ? "Account password" : "New password"} error={passwordError}>
        {(props) => <Input {...props} required type="password"
          autoComplete={invitation.hasAccount ? "current-password" : "new-password"}
          value={password} onChange={(event) => setPassword(event.target.value)} />}
      </Field>
      <Button type="submit" busy={busy}>Accept invitation</Button>
    </form>
  );
}
