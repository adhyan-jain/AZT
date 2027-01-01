"use client";

import { useState, type FormEvent } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { EmptyState, Notice } from "@/components/admin/page-parts";
import { EventCheck } from "@/components/events/registration";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import type { FieldErrors } from "@/lib/events";
import { eventFieldErrors } from "@/lib/events-api";
import { uploadEventImage } from "../details-form";
import type { Entry, Photo, StaffEvent } from "../types";
import { entryCommand } from "./entries";
import type { EventChange } from "./workflow";

const approvalBlock = (event: StaffEvent) =>
  event.deletedAt ? "पहले event restore करें।" : event.state === "DRAFT" || event.state === "CANCELLED" ? "Event publish होना चाहिए।" : undefined;

export function Results({ event, change, refresh }: { event: StaffEvent; change: EventChange; refresh: () => Promise<void> }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [held, setHeld] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const entries = event.entries.filter(({ state, duplicateOfId, redactedAt }) =>
    (state === "ACCEPTED" || state === "ATTENDED") && !duplicateOfId && !redactedAt);
  const blocked = approvalBlock(event);

  async function approve() {
    setBusy(true); setStatus(""); setError(""); setHeld([]);
    try {
      const { heldBack } = await change("approve-results");
      setHeld((heldBack ?? []).filter((id): id is number => typeof id === "number"));
      setStatus("Results approve हो गए हैं।");
    } catch (err) {
      setError(errorMessage(err, "स्वीकृति नहीं दी जा सकी।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {status && <Notice tone="success">{status}</Notice>}
      {held.length > 0 && <Notice tone="warning">प्रकाशन रुका है। सहमति और पंजीकरण की स्थिति जाँचें।
        <ul className="list-disc pl-5">{held.map((id) => <li key={id}>{event.entries.find((entry) => entry.id === id)?.participantName || `Registration ${id}`}</li>)}</ul>
      </Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button busy={busy} disabled={!!blocked || !entries.some((entry) => entry.resultRank !== null || !!entry.resultText)}
          onClick={() => void approve()}>Approve results</Button>
        <p className="text-meta text-muted">{blocked ?? (event.resultsApprovedAt ? "Results पहले से approve हैं।" : "Publish करने के लिए results लिखें और approve करें।")}</p>
      </div>
      {!entries.length && <EmptyState title="No accepted registrations" />}
      {entries.map((entry) => <ResultForm key={entry.id} event={event} entry={entry} refresh={refresh} />)}
    </div>
  );
}

function ResultForm({ event, entry, refresh }: { event: StaffEvent; entry: Entry; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [success, setSuccess] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const rank = fields.get("resultRank");
    setBusy(true); setMessage(""); setErrors({}); setSuccess(false);
    try {
      await entryCommand(event, entry, "result", { resultRank: rank ? Number(rank) : null, resultText: String(fields.get("resultText") ?? "").trim() || null });
      await refresh();
      setMessage("नतीजा सहेजा गया। इस नतीजे को प्रकाशित करने के लिए स्वीकृति दें।");
      setSuccess(true);
    } catch (err) {
      setErrors(eventFieldErrors(err));
      setMessage(errorMessage(err, "नतीजा सहेजा नहीं जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3 border border-border-dark bg-paper p-4" onSubmit={submit}>
      <h3 className="font-heading text-headline-list">{entry.participantName}</h3>
      <p className="text-meta">{entry.publishResultConsentAt ? "Publication consent received" : "Publication consent pending"}
        {entry.isMinor && !entry.guardianConsentAt && ", guardian consent pending"}</p>
      {message && <Notice tone={success ? "success" : "error"}>{message}</Notice>}
      <Field label="Order" error={errors.resultRank}>
        {(p) => <Input {...p} name="resultRank" type="number" min={1} max={2147483647} defaultValue={entry.resultRank ?? ""} />}
      </Field>
      <Field label="Private result note" error={errors.resultText}>
        {(p) => <Textarea {...p} name="resultText" rows={2} maxLength={1000} defaultValue={entry.resultText ?? ""} />}
      </Field>
      <Button type="submit" variant="secondary" busy={busy} disabled={!!event.deletedAt} className="justify-self-start">Save result</Button>
    </form>
  );
}

export function Gallery({ event, change, refresh }: { event: StaffEvent; change: EventChange; refresh: () => Promise<void> }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [held, setHeld] = useState<{ photoId: number; entryIds: number[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const blocked = approvalBlock(event);

  async function approve() {
    setBusy(true); setStatus(""); setError(""); setHeld([]);
    try {
      const { heldBack } = await change("approve-gallery");
      setHeld((heldBack ?? []).filter((item): item is { photoId: number; entryIds: number[] } => typeof item === "object"));
      setStatus("Gallery approve हो गई है।");
    } catch (err) {
      setError(errorMessage(err, "स्वीकृति नहीं दी जा सकी।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {status && <Notice tone="success">{status}</Notice>}
      {held.length > 0 && <Notice tone="warning">इन तस्वीरों का प्रकाशन रुका है। सहमति और पंजीकरण की स्थिति जाँचें।
        <ul className="list-disc pl-5">{held.map(({ photoId, entryIds }) => (
          <li key={photoId}>
            {event.photos.find(({ id }) => id === photoId)?.altText || `Photo ${photoId}`}
            {": "}{entryIds.map((id) => event.entries.find((entry) => entry.id === id)?.participantName || `Registration ${id}`).join(", ")}
          </li>
        ))}</ul>
      </Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button busy={busy} disabled={!!blocked || !event.photos.length} onClick={() => void approve()}>Approve gallery</Button>
        <p className="text-meta text-muted">{blocked ?? (event.galleryApprovedAt ? "Gallery पहले से approve है।" : "Publish करने के लिए photos approve करें।")}</p>
      </div>
      {!event.photos.length && !adding && <EmptyState title="No photos yet" />}
      {event.photos.map((photo) => <PhotoForm key={photo.id} photo={photo} event={event} refresh={refresh} />)}
      {adding ? <PhotoForm event={event} refresh={async () => {
        await refresh(); setAdding(false); setStatus("तस्वीर जुड़ गई। प्रकाशित करने के लिए गैलरी स्वीकृत करें।");
      }} /> : (
        <div>
          <Button variant="secondary" disabled={!!event.deletedAt || !event.mediaUploadAllowed} onClick={() => setAdding(true)}>Add photo</Button>
          {!event.mediaUploadAllowed && <p className="text-meta text-muted">तस्वीर अपलोड की अनुमति चाहिए।</p>}
        </div>
      )}
    </div>
  );
}

function PhotoForm({ photo, event, refresh }: { photo?: Photo; event: StaffEvent; refresh: () => Promise<void> }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [uploaded, setUploaded] = useState<{ file: File; id: string }>();
  const route = `/api/admin/events/${event.id}/photos`;
  const disabled = !!event.deletedAt || busy;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const entryIds = values.getAll("entryIds").map(Number);
    if (!entryIds.length && !values.has("noParticipants")) {
      setErrors({ entryIds: "तस्वीर में दिख रहे पंजीकरण चुनें या पुष्टि करें" });
      return;
    }
    setBusy(true); setMessage(""); setErrors({}); setSuccess(false);
    try {
      let assetId = photo?.assetId;
      const file = values.get("file");
      if (file instanceof File && file.size) {
        if (uploaded && uploaded.file.name === file.name && uploaded.file.lastModified === file.lastModified && uploaded.file.size === file.size) {
          assetId = uploaded.id;
        } else {
          assetId = (await uploadEventImage(event.id, "GALLERY", file)).id;
          setUploaded({ file, id: assetId });
        }
      }
      if (!assetId) { setErrors({ assetId: "तस्वीर की फ़ाइल चुनें" }); return; }
      const body = {
        assetId, entryIds, expectedVersion: event.version,
        caption: String(values.get("caption") ?? "").trim(), credit: String(values.get("credit") ?? "").trim(),
        altText: String(values.get("altText") ?? "").trim(), order: Number(values.get("order")),
      };
      if (photo) await api.patch(`${route}/${photo.id}`, body);
      else await api.post(route, body);
      await refresh();
      setMessage("तस्वीर सहेजी गई। प्रकाशित करने के लिए गैलरी स्वीकृत करें।");
      setSuccess(true);
    } catch (err) {
      setErrors(eventFieldErrors(err));
      setMessage(errorMessage(err, "तस्वीर सहेजी नहीं जा सकी।"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!photo) return;
    setBusy(true); setMessage(""); setSuccess(false);
    try {
      await api.delete(`${route}/${photo.id}`, { expectedVersion: event.version });
      await refresh();
    } catch (err) {
      setMessage(errorMessage(err, "तस्वीर हटाई नहीं जा सकी।"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3 border border-border-dark bg-paper p-4" onSubmit={submit}>
      {message && <Notice tone={success ? "success" : "error"}>{message}</Notice>}
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- The session is required to preview private media.
        <img src={photo.url} alt={photo.altText} className="max-h-48 w-fit object-contain" />
      )}
      <fieldset disabled={disabled} className="grid gap-3">
        <Field label="Photo file" error={errors.assetId}>
          {(p) => <Input {...p} name="file" type="file" disabled={!event.mediaUploadAllowed} accept="image/jpeg,image/png,image/webp" />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Image description" error={errors.altText}>
            {(p) => <Input {...p} name="altText" required maxLength={300} defaultValue={photo?.altText} />}
          </Field>
          <Field label="Caption" error={errors.caption}>{(p) => <Input {...p} name="caption" maxLength={500} defaultValue={photo?.caption} />}</Field>
          <Field label="Photo credit" error={errors.credit}>{(p) => <Input {...p} name="credit" maxLength={200} defaultValue={photo?.credit} />}</Field>
          <Field label="Display order" error={errors.order}>
            {(p) => <Input {...p} name="order" type="number" min={0} max={10000} required defaultValue={photo?.order ?? event.photos.length} />}
          </Field>
        </div>
        <fieldset className="max-h-64 overflow-auto border border-border px-3" aria-describedby={errors.entryIds ? `photo-entries-${photo?.id ?? "new"}` : undefined}>
          <legend className="px-1 font-bold">Participants in the photo</legend>
          {errors.entryIds && <p className="text-newspaper-red" id={`photo-entries-${photo?.id ?? "new"}`}>{errors.entryIds}</p>}
          {event.entries.filter((entry) => !entry.redactedAt || photo?.entryIds.includes(entry.id)).map((entry) => (
            <label key={entry.id} className="flex min-h-11 items-center gap-3">
              <input name="entryIds" value={entry.id} type="checkbox" className="size-5 shrink-0 accent-newspaper-red"
                defaultChecked={photo?.entryIds.includes(entry.id)} />
              {entry.participantName || `Registration ${entry.id}`}: {entry.publishPhotoConsentAt ? "Consent received" : "Consent pending"}
            </label>
          ))}
          <EventCheck name="noParticipants" defaultChecked={!!photo && !photo.entryIds.length}>No registered participants in the photo</EventCheck>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" busy={busy}>Save photo</Button>
          {photo && <Button variant="danger" onClick={() => setAsk({
            title: "Remove photo", text: "तस्वीर गैलरी से हट जाएगी।", confirm: "Remove photo", run: () => void remove(),
          })}>Remove</Button>}
        </div>
      </fieldset>
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </form>
  );
}
