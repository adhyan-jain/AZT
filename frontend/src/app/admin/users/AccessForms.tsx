"use client";

import { useEffect, useState } from "react";
import { ErrorState } from "@/components/admin/page-parts";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/fields";
import { api, ApiError, errorMessage } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/use-unsaved";
import { conditions, effects, permissionLabel, scopes, type Catalog, type Person, type RoleInfo } from "./people";

const scopeEndpoints = {
  REGION: "/api/regions",
  COMMUNITY: "/api/communities",
  CATEGORY: "/api/categories",
  EDITION: "/api/admin/editions",
};
type FormScope = "GLOBAL" | keyof typeof scopeEndpoints;
type Option = { label: string; value: string };
type ChoiceState = { options?: Option[]; error?: string };
const emailPattern = /^\S+@\S+\.\S+$/;

export function Rights({ role, catalog }: { role: RoleInfo; catalog: Catalog }) {
  if (!role.grants.length) return <p>इस भूमिका से कोई अतिरिक्त अनुमति नहीं मिलती।</p>;
  return (
    <ul className="list-disc space-y-1 ps-6 text-meta">
      {role.grants.map(({ permission, when }) => (
        <li key={permission}>
          {permissionLabel(catalog, permission)}
          {when && ` (${conditions[when] ?? "सीमित अनुमति"})`}
        </li>
      ))}
    </ul>
  );
}

export type AccessInput = { roleKey: string; scopeType: FormScope; scopeId?: string; reason: string };
export type GrantInput = AccessInput & { effect: keyof typeof effects; expiresAt?: string };
type AccessFormProps = { catalog: Catalog; onBusyChange?: (busy: boolean) => void } & (
  | { mode: "invite"; onSubmit: (email: string, input: AccessInput) => Promise<void> }
  | { mode: "grant"; onSubmit: (input: GrantInput) => Promise<void> }
);

export function AccessForm(props: AccessFormProps) {
  const { catalog, mode } = props;
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState("");
  const [scopeType, setScopeType] = useState<FormScope>("GLOBAL");
  const [scopeId, setScopeId] = useState("");
  const [effect, setEffect] = useState<keyof typeof effects>("ALLOW");
  const [expiry, setExpiry] = useState("");
  const [reason, setReason] = useState("");
  const [choices, setChoices] = useState<ChoiceState>({});
  const [request, setRequest] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const role = catalog.roles.find((option) => option.key === roleKey);

  useEffect(() => {
    if (scopeType === "GLOBAL") return;
    const controller = new AbortController();
    type Item = { id: string | number; name?: string; title?: string };
    api.get<{ data: Item[] }>(scopeEndpoints[scopeType], { signal: controller.signal }).then(
      ({ data }) => {
        if (!controller.signal.aborted) setChoices({ options: data.map((item) => ({ value: String(item.id), label: item.name ?? item.title ?? String(item.id) })) });
      },
      (err) => {
        if (!controller.signal.aborted) setChoices({ error: errorMessage(err, "दायरे की सूची नहीं मिली।") });
      },
    );
    return () => controller.abort();
  }, [scopeType, request]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const errors: Record<string, string> = {};
    const expiresAt = expiry ? new Date(expiry) : undefined;
    if (mode === "invite" && !emailPattern.test(email.trim())) errors.email = "सही ईमेल लिखें।";
    if (!roleKey) errors.role = "भूमिका चुनें।";
    if (scopeType !== "GLOBAL" && !scopeId) errors.scope = "दायरा चुनें।";
    if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) errors.expiry = "आगे का समय चुनें।";
    if (!reason.trim()) errors.reason = "कारण लिखें।";
    setFields(errors);
    setError("");
    if (Object.keys(errors).length) return void focusFirstInvalid();
    if (mode === "grant" && effect === "DENY" && !confirmed) {
      setError("रोक लगाने की पुष्टि करें।");
      return;
    }

    setBusy(true);
    props.onBusyChange?.(true);
    try {
      const input = { roleKey, scopeType, ...(scopeId && { scopeId }), reason: reason.trim() };
      if (props.mode === "invite") await props.onSubmit(email.trim(), input);
      else await props.onSubmit({ ...input, effect, ...(expiresAt && { expiresAt: expiresAt.toISOString() }) });
      setEmail("");
      setRoleKey("");
      setScopeType("GLOBAL");
      setScopeId("");
      setReason("");
      setExpiry("");
      setEffect("ALLOW");
      setConfirmed(false);
    } catch (err) {
      setError(errorMessage(err, "बदलाव सहेजा नहीं गया। फिर कोशिश करें।"));
    } finally {
      setBusy(false);
      props.onBusyChange?.(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex max-w-xl flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {mode === "invite" && (
        <Field label="ईमेल" error={fields.email}>
          {(p) => <Input {...p} required type="email" value={email} onChange={(event) => setEmail(event.target.value)} />}
        </Field>
      )}
      <Field label="भूमिका" error={fields.role}>
        {(p) => <Select {...p} value={roleKey} onValueChange={(value) => { setRoleKey(value); setConfirmed(false); }}
          options={catalog.roles.map((option) => ({ value: option.key, label: option.labelHi }))} />}
      </Field>
      {role && <Rights role={role} catalog={catalog} />}
      <Field label="दायरा">
        {(p) => <Select {...p} value={scopeType} onValueChange={(value: FormScope) => {
          setScopeType(value); setScopeId(""); setChoices({}); setConfirmed(false);
        }} options={Object.entries(scopes).filter(([value]) => value !== "CHANNEL").map(([value, label]) => ({ value, label }))} />}
      </Field>
      {scopeType !== "GLOBAL" && (
        choices.error ? <ErrorState message={choices.error} onRetry={() => { setChoices({}); setRequest(request + 1); }} />
          : choices.options ? (
            <Field label={scopes[scopeType]} error={fields.scope} help={choices.options.length ? undefined : "इस दायरे में अभी कुछ नहीं है।"}>
              {(p) => <Select {...p} disabled={!choices.options?.length} value={scopeId}
                onValueChange={(value) => { setScopeId(value); setConfirmed(false); }} options={choices.options ?? []} />}
            </Field>
          ) : <p role="status">दायरे की सूची लोड हो रही है…</p>
      )}
      {mode === "grant" && (
        <>
          <Field label="बदलाव">
            {(p) => <Select {...p} value={effect} onValueChange={(value: keyof typeof effects) => { setEffect(value); setConfirmed(false); }}
              options={Object.entries(effects).map(([value, label]) => ({ value, label }))} />}
          </Field>
          <Field label="अंतिम समय (वैकल्पिक)" error={fields.expiry} help="अपने फ़ोन या कंप्यूटर के समय में चुनें।">
            {(p) => <Input {...p} type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)} />}
          </Field>
          {effect === "DENY" && (
            <Checkbox label="मैं चुने गए दायरे में ये अधिकार रोकना चाहता हूँ"
              checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} />
          )}
        </>
      )}
      <Reason value={reason} onChange={setReason} error={fields.reason} />
      <Button type="submit" busy={busy} disabled={!catalog.roles.length || (scopeType !== "GLOBAL" && !choices.options?.length)}>
        {mode === "invite" ? "निमंत्रण लिंक बनाएँ" : "बदलाव सहेजें"}
      </Button>
    </form>
  );
}

function Reason({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <Field label="कारण" error={error}>
      {(p) => <Textarea {...p} required rows={3} maxLength={500} value={value} onChange={(event) => onChange(event.target.value)} />}
    </Field>
  );
}

export type Change = { title: string; text: string; label: string; run: (reason: string) => Promise<void> };

export function ChangeDialog({ change, onClose, restoreFocus }: {
  change: Change | null;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!change} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      {change && <DialogContent title={change.title} description={change.text} closeDisabled={busy}
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
        <ChangeForm key={change.title} change={change} onClose={onClose} busy={busy} setBusy={setBusy} />
      </DialogContent>}
    </Dialog>
  );
}

function ChangeForm({ change, onClose, busy, setBusy }: {
  change: Change;
  onClose: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      if (!reason.trim()) {
        setMissing(true);
        return void focusFirstInvalid();
      }
      setBusy(true);
      setError("");
      try {
        await change.run(reason.trim());
        onClose();
      } catch (err) {
        setError(errorMessage(err, "बदलाव नहीं हुआ। फिर कोशिश करें।"));
      } finally {
        setBusy(false);
      }
    }}>
      {error && <Notice tone="error">{error}</Notice>}
      <Reason value={reason} onChange={setReason} error={missing && !reason.trim() ? "कारण लिखें।" : undefined} />
      <Button busy={busy} type="submit">{change.label}</Button>
    </form>
  );
}

export function ChangeRole({ person, onDone, onBusyChange }: {
  person?: Person;
  onDone: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const demote = person?.role === "ADMIN";
  const [email, setEmail] = useState(person?.email ?? "");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<{ email?: string; reason?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = {
      email: !emailPattern.test(email.trim()) ? "सही ईमेल लिखें।" : undefined,
      reason: !reason.trim() ? "कारण लिखें।" : undefined,
    };
    setFields(found);
    if (found.email || found.reason) return void focusFirstInvalid();
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      await api.put("/api/users/role", {
        email: email.trim(),
        role: demote ? "VIEWER" : "ADMIN",
        reason: reason.trim(),
        ...(override && { overrideUnverifiedEmail: true }),
      });
      onDone();
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { requires?: string } | undefined) : undefined;
      const message = errorMessage(err, "भूमिका नहीं बदली।");
      if (details?.requires === "overrideUnverifiedEmail") setOverride(message);
      else setError(message);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {override && <Notice tone="warning">{override}</Notice>}
      {person ? <p className="break-all">{person.email}</p> : (
        <Field label="ईमेल" error={fields.email}>
          {(p) => <Input {...p} type="email" required value={email} onChange={(event) => { setEmail(event.target.value); setOverride(""); }} />}
        </Field>
      )}
      <Reason value={reason} onChange={setReason} error={fields.reason} />
      <Button type="submit" busy={busy}>
        {demote ? "व्यवस्थापक की भूमिका हटाएँ" : override ? "फिर भी व्यवस्थापक बनाएँ" : "व्यवस्थापक बनाएँ"}
      </Button>
    </form>
  );
}
