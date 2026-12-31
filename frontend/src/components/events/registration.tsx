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

export const resultConsentLabel = "नतीजों में मेरा नाम, उम्र वर्ग, क्रम और इलाका दिखाने की सहमति है";
export const photoConsentLabel = "गैलरी में मेरी तस्वीर दिखाने की सहमति है";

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
      setMessage(errorMessage(error, "पंजीकरण नहीं हो सका। फिर कोशिश करें।"));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${label} कॉपी हो गया`);
    } catch {
      setCopied("कॉपी नहीं हो सका। ऊपर दिया पाठ चुनकर कॉपी करें।");
    }
  }

  if (receipt) return (
    <div className="space-y-3 border border-border-dark bg-paper p-4">
      <h3 ref={receiptRef} tabIndex={-1} className="font-heading text-headline-list">पंजीकरण मिल गया</h3>
      <Notice tone="success">{entryStates[receipt.state]}</Notice>
      <p>संदर्भ और कोड सुरक्षित रखें। कोड केवल अभी दिखेगा।</p>
      {([["संदर्भ", receipt.reference], ["निजी कोड", receipt.code]] as const).map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-center gap-3">
          <p><strong>{label}</strong> <bdi className="break-all font-mono">{value}</bdi></p>
          <Button variant="secondary" onClick={() => copy(value, label)}>{label} कॉपी करें</Button>
        </div>
      ))}
      <p role="status">{copied}</p>
      <TextLink href="/events/entry">अपना पंजीकरण देखें</TextLink>
    </div>
  );

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="grid max-w-2xl gap-4">
      {message && <Notice tone="error">{message}</Notice>}
      <Honeypot />
      <Field label="प्रतिभागी का नाम" error={errors.participantName}>
        {(p) => <Input {...p} required name="participantName" autoComplete="name" maxLength={160} />}
      </Field>
      <Field label="इलाका" error={errors.locality}>
        {(p) => <Input {...p} required name="locality" autoComplete="address-level2" maxLength={160} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="फ़ोन" help="फ़ोन या ईमेल में से एक ज़रूरी है" error={errors.phone}>
          {(p) => <Input {...p} type="tel" name="phone" autoComplete="tel" maxLength={30} />}
        </Field>
        <Field label="ईमेल" error={errors.email}>
          {(p) => <Input {...p} type="email" name="email" autoComplete="email" maxLength={254} />}
        </Field>
      </div>
      {banded ? (
        <Field label="जन्म तारीख" help="उम्र कार्यक्रम की तारीख पर गिनी जाएगी" error={errors.dateOfBirth}>
          {(p) => <Input {...p} type="date" required name="dateOfBirth" autoComplete="bday" value={birth} onChange={(e) => setBirth(e.target.value)} />}
        </Field>
      ) : (
        <Field label="कार्यक्रम के दिन प्रतिभागी की उम्र" error={errors.isMinor}>
          {(p) => <select {...p} required name="isMinor" className={controlClass} value={minor} onChange={(e) => setMinor(e.target.value)}>
            <option value="">चुनें</option><option value="no">18 साल या अधिक</option><option value="yes">18 साल से कम</option>
          </select>}
        </Field>
      )}
      {isMinor && (
        <fieldset className="grid gap-4 border border-border p-3">
          <legend className="px-1 font-semibold">अभिभावक की जानकारी</legend>
          <Field label="अभिभावक का नाम" error={errors.guardianName}>
            {(p) => <Input {...p} required name="guardianName" maxLength={160} />}
          </Field>
          <Field label="अभिभावक का फ़ोन" error={errors.guardianPhone}>
            {(p) => <Input {...p} required type="tel" name="guardianPhone" maxLength={30} />}
          </Field>
          <EventCheck id="guardian-consent" name="guardianConsent" error={errors.guardianConsent}>मैं अभिभावक हूँ और भाग लेने की सहमति देता या देती हूँ।</EventCheck>
        </fieldset>
      )}
      <fieldset className="border border-border p-3">
        <legend className="px-1 font-semibold">प्रकाशन की सहमति (वैकल्पिक)</legend>
        <EventCheck name="publishResultConsent">{resultConsentLabel}</EventCheck>
        <EventCheck name="publishPhotoConsent">{photoConsentLabel}</EventCheck>
      </fieldset>
      <Button type="submit" busy={busy} className="justify-self-start">पंजीकरण भेजें</Button>
    </form>
  );
}
