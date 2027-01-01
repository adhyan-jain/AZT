"use client";

import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { LoadingState, Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { owesMfa, useAuth } from "@/lib/auth";
import { afterLogin, loginPath } from "@/lib/next-path";

// The secret lives only in component state: never in the address, storage or a third-party request.
type Setup = { secret: string; qr: string };

export default function MfaClient() {
  const router = useRouter();
  const wanted = useSearchParams().get("next");
  const { user, mfa, access, loading, refresh, logout } = useAuth();
  const next = afterLogin(wanted, access.staff);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [kept, setKept] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (loading || codes) return;
    if (!user) router.replace(loginPath("/login", wanted));
    else if (!owesMfa(mfa)) router.replace(next);
  }, [loading, user, mfa, codes, next, wanted, router]);

  if (loading || !user || !mfa) return <LoadingState />;

  async function run(work: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  const enrol = () =>
    run(async () => {
      const { data } = await api.post<{ data: { secret: string; otpauthUrl: string } }>("/api/auth/mfa/enrol", undefined, { stay: true });
      setSetup({ secret: data.secret, qr: await QRCode.toDataURL(data.otpauthUrl, { margin: 4, width: 240 }) });
    }, "Could not start setup.");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (!value) return setError("Enter the code.");
    void run(async () => {
      if (mfa.enrolled) {
        await api.post("/api/auth/mfa/verify", recovery ? { recoveryCode: value } : { code: value }, { stay: true });
        await refresh();
      } else {
        const { data } = await api.post<{ data: { recoveryCodes: string[] } }>("/api/auth/mfa/confirm", { code: value }, { stay: true });
        setCodes(data.recoveryCodes);
      }
      setCode("");
    }, "Could not verify the code.");
  };

  if (codes) {
    const text = codes.join("\n");
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="warning">These recovery codes will only be shown once. You will need them to sign in if you lose your phone. Each code works once.</Notice>
        <ul className="border border-border bg-paper p-4 font-mono">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setError("Could not copy. Select the codes and copy them."))}>
            {copied ? "Copied" : "Copy all"}
          </Button>
          <Button asChild variant="secondary">
            <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="azt-recovery-codes.txt">
              Download file
            </a>
          </Button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Checkbox label="I have saved these codes in a safe place" checked={kept} onCheckedChange={(v) => setKept(v === true)} />
        <Button
          disabled={!kept}
          busy={busy}
          onClick={() => void run(async () => {
            await refresh();
            setCodes(null);
          }, "Could not continue. Please try again.")}
        >
          Continue
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}

      {!mfa.enrolled && !setup && (
        <>
          <p>Editing requires a second code along with your password. Install an authenticator app on your phone, then begin.</p>
          <Button busy={busy} onClick={enrol}>
            Start setup
          </Button>
        </>
      )}

      {!mfa.enrolled && setup && (
        <>
          <p>1. Scan this QR code with your authenticator app.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL drawn in this browser */}
          <img src={setup.qr} alt="QR code for authenticator app" width={240} height={240} className="self-center border border-border-dark" />
          <p>If scanning does not work, enter this key in the app:</p>
          <p className="border border-border bg-paper p-3 text-center font-mono break-all">{setup.secret.match(/.{1,4}/g)?.join(" ")}</p>
          <p>2. Enter the 6-digit code shown in the app.</p>
        </>
      )}

      {(mfa.enrolled || setup) && (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label={recovery ? "Recovery code" : "6-digit code"} help={recovery ? "Any one code from setup." : "Check your authenticator app."}>
            {(p) => (
              <Input
                {...p}
                value={code}
                autoFocus
                spellCheck={false}
                autoComplete="one-time-code"
                inputMode={recovery ? "text" : "numeric"}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" busy={busy}>
            {mfa.enrolled ? "Verify and continue" : "Confirm"}
          </Button>
        </form>
      )}

      {mfa.enrolled && (
        <Button
          variant="link"
          onClick={() => {
            setRecovery(!recovery);
            setCode("");
            setError("");
          }}
        >
          {recovery ? "Use app code" : "No phone? Use a recovery code"}
        </Button>
      )}
      <Button variant="link" onClick={logout}>
        Log out
      </Button>
    </div>
  );
}
