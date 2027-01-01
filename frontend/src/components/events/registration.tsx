"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { TextLink } from "@/components/azt/heading";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { controlClass, Field, Input } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { entryStates, eventHref, localEventDate, registrationAge, validateRegistration, type EntryState, type FieldErrors, type PublicEvent } from "@/lib/events";
import { eventFieldErrors } from "@/lib/events-api";

type Issued = { reference: string; code: string; state: EntryState };

export function Honeypot() {
  return <div hidden aria-hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>;
}

export function EventCheck({ name, children, error, id, defaultChecked }: {
  name: string; children: string; error?: string; id?: string; defaultChecked?: boolean;
}) {
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input className="size-5 shrink-0 accent-newspaper-red" type="checkbox" name={name} id={id}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined} defaultChecked={defaultChecked} />
        {children}
      </label>
      {error && <p id={`${id}-error`} className="text-meta text-newspaper-red">{error}</p>}
    </div>
  );
}

export const resultConsentLabel = "I consent to showing my name, age group, rank and locality in results";
export const photoConsentLabel = "I consent to showing my photo in the gallery";

export function Registration({ event }: { event: Pick<PublicEvent, "slug" | "startsAt" | "ageBands"> }) {
  const [birth, setBirth] = useState("");
  const [minor, setMinor] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<Issued>();
  const [copied, setCopied] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const receiptRef = useRef<HTMLHeadingElement>(null);
  const banded = event.ageBands.length > 0;
  const age = registrationAge(birth, event.startsAt);
  const isMinor = banded ? age !== undefined && age >= 0 && age < 18 : minor === "yes";

  useEffect(() => {
    if (receipt) receiptRef.current?.focus();
    else if (Object.keys(errors).length) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [receipt, errors]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const nextErrors = validateRegistration(fields, event.startsAt, event.ageBands, localEventDate(new Date().toISOString()));
    setErrors(nextErrors);
    setMessage("");
    if (Object.keys(nextErrors).length) return;
    const trimmed = (key: string) => fields[key]?.trim() || undefined;
    setBusy(true);
    try {
      const { data } = await api.post<{ data: Issued }>(`/api${eventHref(event.slug)}/entries`, {
        participantName: trimmed("participantName"), locality: trimmed("locality"),
        phone: trimmed("phone"), email: trimmed("email"),
        dateOfBirth: banded ? birth : undefined, isMinor: banded ? undefined : isMinor,
        guardianName: trimmed("guardianName"), guardianPhone: trimmed("guardianPhone"),
        guardianConsent: isMinor && fields.guardianConsent === "on", guardianConsentVersion: isMinor ? "1" : undefined,
        publishResultConsent: fields.publishResultConsent === "on", publishPhotoConsent: fields.publishPhotoConsent === "on",
        website: fields.website,
      });
      setReceipt(data);
    } catch (error) {
      setErrors(eventFieldErrors(error));
      setMessage(errorMessage(error, "Could not register. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${label} copied`);
    } catch {
      setCopied("Could not copy. Select the text above and copy it.");
    }
  }

  if (receipt) return (
    <div className="space-y-3 border border-border-dark bg-paper p-4">
      <h3 ref={receiptRef} tabIndex={-1} className="font-heading text-headline-list">Registration received</h3>
      <Notice tone="success">{entryStates[receipt.state]}</Notice>
      <p>Keep your reference and code safe. The code is shown only once.</p>
      {([["Reference", receipt.reference], ["Private code", receipt.code]] as const).map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-center gap-3">
          <p><strong>{label}</strong> <bdi className="break-all font-mono">{value}</bdi></p>
          <Button variant="secondary" onClick={() => copy(value, label)}>Copy {label}</Button>
        </div>
      ))}
      <p role="status">{copied}</p>
      <TextLink href="/events/entry">View your registration</TextLink>
    </div>
  );

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="grid max-w-2xl gap-4">
      {message && <Notice tone="error">{message}</Notice>}
      <Honeypot />
      <Field label="Participant name" error={errors.participantName}>
        {(p) => <Input {...p} required name="participantName" autoComplete="name" maxLength={160} />}
      </Field>
      <Field label="Locality" error={errors.locality}>
        {(p) => <Input {...p} required name="locality" autoComplete="address-level2" maxLength={160} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone" help="Either phone or email is required" error={errors.phone}>
          {(p) => <Input {...p} type="tel" name="phone" autoComplete="tel" maxLength={30} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <Input {...p} type="email" name="email" autoComplete="email" maxLength={254} />}
        </Field>
      </div>
      {banded ? (
        <Field label="Date of birth" help="Age is calculated as of the event date" error={errors.dateOfBirth}>
          {(p) => <Input {...p} type="date" required name="dateOfBirth" autoComplete="bday" value={birth} onChange={(e) => setBirth(e.target.value)} />}
        </Field>
      ) : (
        <Field label="Participant age on event day" error={errors.isMinor}>
          {(p) => <select {...p} required name="isMinor" className={controlClass} value={minor} onChange={(e) => setMinor(e.target.value)}>
            <option value="">Select</option><option value="no">18 years or older</option><option value="yes">Under 18 years</option>
          </select>}
        </Field>
      )}
      {isMinor && (
        <fieldset className="grid gap-4 border border-border p-3">
          <legend className="px-1 font-semibold">Guardian details</legend>
          <Field label="Guardian name" error={errors.guardianName}>
            {(p) => <Input {...p} required name="guardianName" maxLength={160} />}
          </Field>
          <Field label="Guardian phone" error={errors.guardianPhone}>
            {(p) => <Input {...p} required type="tel" name="guardianPhone" maxLength={30} />}
          </Field>
          <EventCheck id="guardian-consent" name="guardianConsent" error={errors.guardianConsent}>I am the guardian and give permission to participate.</EventCheck>
        </fieldset>
      )}
      <fieldset className="border border-border p-3">
        <legend className="px-1 font-semibold">Publication consent (optional)</legend>
        <EventCheck name="publishResultConsent">{resultConsentLabel}</EventCheck>
        <EventCheck name="publishPhotoConsent">{photoConsentLabel}</EventCheck>
      </fieldset>
      <Button type="submit" busy={busy} className="justify-self-start">Submit registration</Button>
    </form>
  );
}
