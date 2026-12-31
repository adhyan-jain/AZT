"use client";

import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/fields";
import { api, errorMessage, registerReauthPrompt, type ReauthMethod } from "@/lib/api";

type Challenge = { methods: ReauthMethod[]; finish: (verified: boolean) => void };
const labels = { password: "पासवर्ड", code: "6 अंकों का कोड" };

export default function ReauthDialog() {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const active = useRef<Challenge | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unregister = registerReauthPrompt((methods) => new Promise<boolean>((finish) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const next = { methods, finish };
      active.current = next;
      setChallenge(next);
    }));
    return () => {
      unregister();
      active.current?.finish(false);
      active.current = null;
    };
  }, []);

  function close(verified: boolean) {
    active.current?.finish(verified);
    active.current = null;
    setChallenge(null);
  }

  return (
    <Dialog open={!!challenge} onOpenChange={(open) => { if (!open && !busy) close(false); }}>
      {challenge && (
        <DialogContent title="फिर से पहचान की पुष्टि करें" closeDisabled={busy} onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}>
          <ReauthForm methods={challenge.methods} onVerified={() => close(true)} busy={busy} setBusy={setBusy} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function ReauthForm({ methods, onVerified, busy, setBusy }: {
  methods: ReauthMethod[];
  onVerified: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [method, setMethod] = useState(methods[0]);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (method === "code" ? !/^\d{6}$/.test(value) : !value) {
      setFieldError(method === "code" ? "6 अंक लिखें।" : "पासवर्ड लिखें।");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/api/auth/reauth", { [method]: value }, { stay: true });
      onVerified();
    } catch (err) {
      setError(errorMessage(err, "पुष्टि नहीं हो सकी। फिर कोशिश करें।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {methods.length > 1 && (
        <Field label="पुष्टि का तरीका">
          {(props) => <Select {...props} disabled={busy} value={method}
            options={methods.map((value) => ({ value, label: labels[value] }))}
            onValueChange={(next: ReauthMethod) => { setMethod(next); setValue(""); setError(""); setFieldError(""); }} />}
        </Field>
      )}
      <Field label={labels[method]} error={fieldError}>
        {(props) => <Input {...props} value={value} disabled={busy}
          type={method === "password" ? "password" : "text"}
          autoComplete={method === "password" ? "current-password" : "one-time-code"}
          inputMode={method === "code" ? "numeric" : undefined}
          maxLength={method === "code" ? 6 : undefined}
          onChange={(event) => { setValue(event.target.value); setFieldError(""); }} />}
      </Field>
      <Button type="submit" busy={busy}>पुष्टि करें</Button>
    </form>
  );
}
