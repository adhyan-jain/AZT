"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Notice } from "@/components/azt/messages";
import { EventCheck } from "@/components/events/registration";
import { Button } from "@/components/ui/button";
import { controlClass, Field, Input, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { eventKinds, showEventDate, type FieldErrors, type Taxon } from "@/lib/events";
import { eventFieldErrors } from "@/lib/events-api";
import type { Saved, StaffEvent } from "./types";

const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
export const localInput = (iso: string | null | undefined) => iso ? formatter.format(new Date(iso)).replace(" ", "T") : "";
const instant = (value: string) => value ? `${value.length === 10 ? `${value}T00:00` : value}:00+05:30` : null;
export const datePayload = (values: FormData) => ({
  startsAt: instant(String(values.get("startsAt") ?? "")),
  endsAt: instant(String(values.get("endsAt") ?? "")),
  allDay: values.has("allDay"),
});

export function ScheduleFields({ event, errors = {} }: { event?: StaffEvent; errors?: FieldErrors }) {
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [start, setStart] = useState(localInput(event?.startsAt));
  const [end, setEnd] = useState(localInput(event?.endsAt));
  const show = (value: string) => allDay ? value.slice(0, 10) : value.length === 10 ? `${value}T00:00` : value;
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 font-bold">Event time (India time)</legend>
      <label className="flex min-h-11 items-center gap-3">
        <input name="allDay" type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-5 accent-newspaper-red" />
        All day
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start date" error={errors.startsAt}>
          {(p) => <Input {...p} required name="startsAt" type={allDay ? "date" : "datetime-local"} value={show(start)} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        <Field label="End date" error={errors.endsAt}>
          {(p) => <Input {...p} name="endsAt" type={allDay ? "date" : "datetime-local"} value={show(end)} onChange={(e) => setEnd(e.target.value)} />}
        </Field>
      </div>
    </fieldset>
  );
}

type BandFields = { id?: number; label: string; minAge: string; maxAge: string; capacity: string };
const emptyBand = { label: "", minAge: "", maxAge: "", capacity: "" };
const fields = [
  ["label", "Age group name"], ["minAge", "Minimum age"], ["maxAge", "Maximum age"], ["capacity", "Places"],
] as const;

export async function uploadEventImage(id: number, kind: "COVER" | "GALLERY", file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await api.post<{ data: { id: string; url: string } }>(`/api/admin/events/${id}/media/${kind}`, form)).data;
}

function TaxonomyFields({ event }: { event?: StaffEvent }) {
  const [options, setOptions] = useState<{ communities: Taxon[]; regions: Taxon[] }>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const options = { signal: ctrl.signal };
    Promise.all([api.get<{ data: Taxon[] }>("/api/communities", options), api.get<{ data: Taxon[] }>("/api/regions", options)])
      .then(([communities, regions]) => {
        if (!ctrl.signal.aborted) setOptions({ communities: communities.data, regions: regions.data });
      }).catch(() => { if (!ctrl.signal.aborted) setError(true); });
    return () => ctrl.abort();
  }, [retry]);

  if (error) return <Notice tone="error" action={
    <Button variant="secondary" onClick={() => { setError(false); setRetry((n) => n + 1); }}>Try again</Button>
  }>समुदाय और क्षेत्र लोड नहीं हो सके।</Notice>;
  if (!options) return <p role="status">समुदाय और क्षेत्र लोड हो रहे हैं…</p>;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(["communities", "regions"] as const).map((type) => (
        <fieldset key={type} className="max-h-56 overflow-auto border border-border px-3">
          <legend className="px-1 font-bold">{type === "communities" ? "Communities" : "Region"}</legend>
          <input name={`${type}Loaded`} type="hidden" value="yes" />
          {!options[type].length && <p className="py-3 text-muted">कोई विकल्प नहीं है</p>}
          {options[type].map(({ id, name }) => (
            <label key={id} className="flex min-h-11 items-center gap-3">
              <input name={type} value={id} type="checkbox" className="size-5 shrink-0 accent-newspaper-red"
                defaultChecked={event?.[type].some((item) => item.id === id)} />
              {name}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export default function DetailsForm({ event, onSave, disabled }: {
  event?: StaffEvent; onSave: (data: Saved) => void | Promise<void>; disabled?: boolean;
}) {
  const initialBands = event?.ageBands.map(({ id, label, minAge, maxAge, capacity }) =>
    ({ id, label, minAge: String(minAge), maxAge: String(maxAge), capacity: capacity?.toString() ?? "" })) ?? [];
  const [kind, setKind] = useState(event?.kind ?? "EVENT");
  const [bands, setBands] = useState<BandFields[]>(initialBands);
  const [cover, setCover] = useState<{ id: string; url: string } | null>();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const hasEntries = !!event?.entries.length;
  const draft = !event || event.state === "DRAFT";
  const coverUrl = cover === undefined ? event?.coverUrl : cover?.url;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || disabled) return;
    const values = new FormData(e.currentTarget);
    const value = (key: string) => String(values.get(key) ?? "").trim();
    const num = (key: string) => value(key) ? Number(value(key)) : null;
    const input = {
      title: value("title"), kind, summary: value("summary"), body: value("body"), venue: value("venue"), address: value("address"),
      organiser: value("organiser"), mapUrl: value("mapUrl") || null, ...(draft ? datePayload(values) : {}),
      registrationOpensAt: instant(value("registrationOpensAt")), registrationClosesAt: instant(value("registrationClosesAt")),
      capacity: num("capacity"), waitlistEnabled: values.has("waitlistEnabled"), rules: value("rules"),
      contact: value("contact") || null, storyId: num("storyId"),
      communityIds: values.has("communitiesLoaded") ? values.getAll("communities").map(Number) : undefined,
      regionIds: values.has("regionsLoaded") ? values.getAll("regions").map(Number) : undefined,
      coverAssetId: cover === undefined ? undefined : cover?.id ?? null,
      ageBands: JSON.stringify(bands) === JSON.stringify(initialBands) ? undefined
        : kind === "COMPETITION" ? bands.map((band) => ({
          id: band.id, label: band.label.trim(), minAge: Number(band.minAge), maxAge: Number(band.maxAge),
          capacity: band.capacity ? Number(band.capacity) : null,
        })) : [],
    };
    setBusy(true); setMessage(""); setErrors({});
    try {
      const { data } = event
        ? await api.patch<{ data: Saved }>(`/api/admin/events/${event.id}`, { ...input, expectedVersion: event.version })
        : await api.post<{ data: Saved }>("/api/admin/events", input);
      await onSave(data);
    } catch (error) {
      setErrors(eventFieldErrors(error));
      setMessage(errorMessage(error, "कार्यक्रम सहेजा नहीं जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  async function selectCover(file: File) {
    if (!event) return;
    setBusy(true); setMessage("");
    try {
      setCover(await uploadEventImage(event.id, "COVER", file));
    } catch (error) {
      setMessage(errorMessage(error, "तस्वीर नहीं जुड़ सकी।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {message && <Notice tone="error">{message}</Notice>}
      {event?.deletedAt && <Notice tone="info">बदलाव से पहले कार्यक्रम वापस लाएँ।</Notice>}
      <fieldset disabled={busy || disabled || !!event?.deletedAt} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" error={errors.title}>{(p) => <Input {...p} required name="title" maxLength={200} defaultValue={event?.title} />}</Field>
          <Field label="Type" help={hasEntries ? "Registration के बाद type तय रहता है।" : undefined} error={errors.kind}>
            {(p) => <select {...p} className={controlClass} name="kind" value={kind} disabled={hasEntries} onChange={(e) => {
              setKind(e.target.value as keyof typeof eventKinds);
              if (e.target.value === "EVENT") setBands([]);
            }}>
              {Object.entries(eventKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>}
          </Field>
        </div>
        <Field label="Summary" error={errors.summary}>{(p) => <Textarea {...p} required name="summary" maxLength={600} rows={2} defaultValue={event?.summary} />}</Field>
        <Field label="Description" error={errors.body}>{(p) => <Textarea {...p} name="body" rows={5} maxLength={100000} defaultValue={event?.body} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Location" error={errors.venue}>{(p) => <Input {...p} required name="venue" maxLength={200} defaultValue={event?.venue} />}</Field>
          <Field label="Address" error={errors.address}>{(p) => <Input {...p} required name="address" maxLength={400} defaultValue={event?.address} />}</Field>
          <Field label="Directions link" help="HTTPS link डालें।" error={errors.mapUrl}>{(p) => <Input {...p} name="mapUrl" type="url" maxLength={2000} defaultValue={event?.mapUrl ?? ""} />}</Field>
          <Field label="Organiser" error={errors.organiser}>{(p) => <Input {...p} required name="organiser" maxLength={200} defaultValue={event?.organiser} />}</Field>
        </div>
        <Field label="Public organiser contact" error={errors.contact}>{(p) => <Textarea {...p} name="contact" rows={2} maxLength={500} defaultValue={event?.contact ?? ""} />}</Field>
        {draft ? <ScheduleFields event={event} errors={errors} /> : event && (
          <p>Date <strong>{showEventDate(event.startsAt, event.allDay)}</strong>{event.endsAt && ` to ${showEventDate(event.endsAt, event.allDay)}`}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Registration opens (India time)" error={errors.registrationOpensAt}>
            {(p) => <Input {...p} name="registrationOpensAt" type="datetime-local" defaultValue={localInput(event?.registrationOpensAt)} />}
          </Field>
          <Field label="Registration closes (India time)" error={errors.registrationClosesAt}>
            {(p) => <Input {...p} name="registrationClosesAt" type="datetime-local" defaultValue={localInput(event?.registrationClosesAt)} />}
          </Field>
          <Field label="Total places" help="कोई सीमा तय करने की ज़रूरत न हो तो खाली छोड़ें।" error={errors.capacity}>
            {(p) => <Input {...p} type="number" min={1} max={2147483647} name="capacity" defaultValue={event?.capacity ?? ""} />}
          </Field>
          <EventCheck name="waitlistEnabled" defaultChecked={event?.waitlistEnabled}>Enable waitlist</EventCheck>
        </div>
        <Field label="Rules" error={errors.rules}>{(p) => <Textarea {...p} name="rules" rows={3} maxLength={15000} defaultValue={event?.rules} />}</Field>
        {kind === "COMPETITION" && (
          <fieldset className="space-y-3 border border-border p-3">
            <legend className="px-1 font-bold">Age group</legend>
            {errors.ageBands && <Notice tone="error">{errors.ageBands}</Notice>}
            {bands.map((band, index) => (
              <div className="grid gap-2 border-b border-border pb-3 md:grid-cols-2 xl:grid-cols-5 xl:items-end" key={band.id ? `band-${band.id}` : `new-${index}`}>
                {fields.map(([key, label]) => (
                  <Field key={key} label={label} error={errors.ageBands}>
                    {(p) => <Input {...p} required={key !== "capacity"} type={key === "label" ? "text" : "number"}
                      min={key === "capacity" ? 1 : 0} max={key === "capacity" ? 2147483647 : 130}
                      maxLength={key === "label" ? 100 : undefined} value={band[key]} onChange={(e) =>
                        setBands((current) => current.map((item, i) => i === index ? { ...item, [key]: e.target.value } : item))} />}
                  </Field>
                ))}
                <div>
                  <Button variant="secondary" disabled={event?.entries.some(({ ageBandId }) => ageBandId === band.id)}
                    onClick={() => setBands((current) => current.filter((_, i) => i !== index))}>Remove</Button>
                  {event?.entries.some(({ ageBandId }) => ageBandId === band.id) && <p className="text-meta text-muted">इस age group में registrations हैं।</p>}
                </div>
              </div>
            ))}
            <Button variant="secondary" disabled={bands.length === 30} onClick={() => setBands((current) => [...current, emptyBand])}>Add age group</Button>
          </fieldset>
        )}
        <TaxonomyFields event={event} />
        <Field label="Related story ID" error={errors.storyId}>
          {(p) => <Input {...p} name="storyId" type="number" min={1} defaultValue={event?.storyId ?? ""} />}
        </Field>
        {event && (
          <div className="grid gap-2">
            {coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- The session is required to preview private media.
              <img src={coverUrl} alt="Main photo" className="max-h-48 w-fit object-contain" />
            )}
            <Field label="Main photo" help={event.mediaUploadAllowed ? "JPEG, PNG या WebP file चुनें।" : "Photo upload करने की अनुमति चाहिए।"} error={errors.coverAssetId}>
              {(p) => <Input {...p} type="file" disabled={!event.mediaUploadAllowed} accept="image/jpeg,image/png,image/webp"
                onChange={(e) => { const file = e.currentTarget.files?.[0]; if (file) void selectCover(file); }} />}
            </Field>
            {coverUrl && <Button variant="secondary" className="justify-self-start" onClick={() => setCover(null)}>Remove main photo</Button>}
          </div>
        )}
        <Button type="submit" busy={busy} className="justify-self-start">{event ? "Save changes" : "Create draft"}</Button>
      </fieldset>
    </form>
  );
}
