"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { controlClass, Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus, uploadFile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { listingFields, listingKinds, type FieldKey, type PublicListing } from "@/lib/directory";
import { formatDateTime } from "@/lib/issues";

type ListingState = "DRAFT" | "REVIEW" | "LIVE" | "EXPIRED" | "WITHDRAWN";
type Listing = {
  id: number; slug: string; kind: PublicListing["kind"]; state: ListingState; actions: ListingState[]; version: number;
  consentAt: string | null; expiresAt: string | null; consentPurpose: string | null; consentEvidence: string | null;
  fields: { field: FieldKey; value: string; approved: boolean; assetName?: string | null }[];
};
type Request = { id: number; reference: string; title: string };
const states = { DRAFT: "Draft", REVIEW: "In review", LIVE: "Published", EXPIRED: "Consent expired", WITHDRAWN: "Removed" };
const actions = { DRAFT: "Open draft", REVIEW: "Send for review", LIVE: "Publish", WITHDRAWN: "Withdraw", EXPIRED: "Consent expired" };
const values = Object.keys(listingFields) as FieldKey[];
const endpoint = "/api/admin/listings";
const localTime = (value?: string | null) => value ? new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16) : "";
const slugPattern = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;

function ListingForm({ item, close, saved }: { item: Listing | null; close: () => void; saved: () => void }) {
  const { access, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [consented, setConsented] = useState(!!item?.consentAt);
  const [photo, setPhoto] = useState(item?.fields.find((field) => field.field === "PHOTO")?.assetName ?? "");
  const [dateError, setDateError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [slugError, setSlugError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const slug = item?.slug ?? text("slug").normalize("NFC").toLowerCase();
    const at = text("consentAt");
    const expiry = text("expiresAt");
    const picked = data.get("photo");
    const file = picked instanceof File && picked.size ? picked : null;
    const badDate = consented && (!at || !expiry || at >= expiry);
    const badPhoto = !!(file || photo) && !text("PHOTO");
    const badSlug = !slugPattern.test(slug);
    setDateError(badDate ? "आखिरी तारीख सहमति के बाद रखें।" : "");
    setPhotoError(badPhoto ? "तस्वीर का छोटा विवरण लिखें।" : "");
    setSlugError(badSlug ? "लिंक में अक्षर, अंक या डैश रखें।" : "");
    if (badDate || badPhoto || badSlug) return;
    setBusy(true);
    setError("");
    try {
      const assetName = file ? (await uploadFile("image", file)).split("/").at(-1) : photo;
      if (assetName) setPhoto(assetName);
      await api.put(`${endpoint}/${encodeURIComponent(slug)}`, {
        expectedVersion: item?.version ?? 0, kind: text("kind"), slug,
        consent: consented ? { purpose: text("purpose"), evidence: text("evidence"), at: `${at}:00+05:30`, expiresAt: `${expiry}:00+05:30` } : null,
        fields: values.flatMap((field) => {
          const value = text(field);
          if (!value || field === "PHOTO" && !assetName) return [];
          return [{ field, value, approved: consented && data.has(`show-${field}`), ...(field === "PHOTO" ? { assetName } : {}) }];
        }),
      });
      saved();
    } catch (err) {
      setError(errorMessage(err, "नाम सहेजा नहीं जा सका।"));
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={save} className="mb-6 grid max-w-2xl gap-4 border border-border bg-paper p-4">
    <h2 className="font-heading text-headline-list">{item ? "Edit name" : "Add name"}</h2>
    {error && <Notice tone="error">{error}</Notice>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Name type">{(p) => <select {...p} name="kind" autoFocus className={controlClass} defaultValue={item?.kind}>
        {Object.entries(listingKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>}</Field>
      <Field label="Web address name" error={slugError}>{(p) => <Input {...p} name="slug" defaultValue={item?.slug} readOnly={!!item} required maxLength={150} />}</Field>
    </div>
    <section className="grid gap-3 border-t border-border-dark pt-3">
      <h3 className="font-heading text-headline-list">Written consent</h3>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={consented} onChange={(event) => setConsented(event.target.checked)} /> Written consent received</label>
      {consented ? <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Consent covers">{(p) => <Input {...p} required name="purpose" defaultValue={item?.consentPurpose ?? ""} maxLength={300} />}</Field>
        <Field label="Consent record">{(p) => <Input {...p} required name="evidence" defaultValue={item?.consentEvidence ?? ""} maxLength={1500} />}</Field>
        <Field label="Consent date and time (India time)">{(p) => <Input {...p} required name="consentAt" type="datetime-local" defaultValue={localTime(item?.consentAt)} />}</Field>
        <Field label="Consent expires (India time)" error={dateError}>{(p) => <Input {...p} required name="expiresAt" type="datetime-local" defaultValue={localTime(item?.expiresAt)} />}</Field>
      </div> : <p>सहमति के बिना नाम सिर्फ मसौदे में रहेगा।</p>}
    </section>
    <section className="grid gap-x-4 gap-y-3 border-t border-border-dark pt-3 sm:grid-cols-2">
      <h3 className="font-heading text-headline-list sm:col-span-2">Details</h3>
    {values.map((field) => {
      const initial = item?.fields.find((row) => row.field === field);
      return <fieldset key={field} className={cn("grid content-start gap-1", (field === "DESCRIPTION" || field === "PHOTO") && "sm:col-span-2")}>
        <legend className="sr-only">{listingFields[field]}</legend>
        {field === "PHOTO" && (user?.role === "ADMIN" || access.permissions.includes("media.upload")) && <Field label="Choose photo">
          {(p) => <Input {...p} name="photo" type="file" accept="image/jpeg,image/png,image/webp" />}
        </Field>}
        {field === "PHOTO" && photo && <div className="flex items-center gap-2"><span>Photo attached</span>
          <Button variant="text" onClick={() => setPhoto("")}>Remove photo</Button></div>}
        <Field label={field === "PHOTO" ? "Image description" : listingFields[field]} error={field === "PHOTO" ? photoError : undefined}>
          {(p) => field === "DESCRIPTION" ? <Textarea {...p} name={field} defaultValue={initial?.value} maxLength={1500} rows={3} /> :
            <Input {...p} name={field} type={field === "WEBSITE" ? "url" : "text"} required={field === "NAME"} defaultValue={initial?.value} maxLength={1500} />}
        </Field>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name={`show-${field}`} disabled={!consented} defaultChecked={initial?.approved} /> Consent to show this</label>
      </fieldset>;
    })}
    </section>
    <div className="flex flex-wrap gap-2"><Button type="submit" busy={busy}>Save</Button><Button variant="secondary" disabled={busy} onClick={close}>Close</Button></div>
  </form>;
}

export default function AdminListings() {
  const { access, user } = useAuth();
  const toast = useToast();
  const [response, setResponse] = useState<{ data: Listing[]; hasMore: boolean }>();
  const [query, setQuery] = useState({ q: "", page: 1 });
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [selected, setSelected] = useState<Listing | null>();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<{ slug: string; data?: Request[]; error?: string }>();

  const load = useCallback(async () => {
    try {
      setResponse(await api.get(`${endpoint}?${new URLSearchParams({ q: query.q, page: String(query.page) })}`));
      setError("");
      setForbidden(false);
    } catch (err) {
      setForbidden(errorStatus(err) === 403);
      setError(errorMessage(err, "सूची नहीं खुली।"));
    }
  }, [query]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function changeState(item: Listing, state: ListingState) {
    const run = async (reason?: string) => {
      setBusy(true);
      try {
        await api.post(`${endpoint}/${encodeURIComponent(item.slug)}/state/${state}`, { expectedVersion: item.version, reason });
        toast({ message: "नाम की स्थिति बदल गई।" });
        await load();
      } catch (err) { toast({ message: errorMessage(err, "नाम की स्थिति नहीं बदली।") }); }
      finally { setBusy(false); }
    };
    if (state === "LIVE" || state === "WITHDRAWN") setAsk({
      title: actions[state], text: state === "LIVE" ? "सहमति वाली जानकारी वेबसाइट पर दिखेगी।" : "नाम और उसकी तस्वीर वेबसाइट से हट जाएँगे।",
      confirm: actions[state], ...(state === "WITHDRAWN" ? { field: { label: "Reason for withdrawal", type: "text" } } : {}),
      run: (value) => void run(value || undefined),
    });
    else void run();
  }

  async function loadRequests(slug: string) {
    setRequests({ slug });
    try {
      const { data } = await api.get<{ data: Request[] }>(`${endpoint}/${encodeURIComponent(slug)}/requests`);
      setRequests((current) => current?.slug === slug ? { slug, data } : current);
    } catch (err) {
      setRequests((current) => current?.slug === slug ? { slug, error: errorMessage(err, "बदलाव के संदेश नहीं खुले।") } : current);
    }
  }

  if (forbidden) return <NoAccess />;
  return <>
    <PageHeader title="Directory names"><Button onClick={() => setSelected(null)}>Add name</Button></PageHeader>
    {selected !== undefined && <ListingForm key={selected?.id ?? "new"} item={selected} close={() => setSelected(undefined)}
      saved={() => { setSelected(undefined); toast({ message: "नाम सहेज दिया गया।" }); void load(); }} />}
    <form className="my-4 flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      setQuery({ q: String(new FormData(event.currentTarget).get("q") ?? ""), page: 1 });
    }}>
      <Field label="Search names">{(p) => <Input {...p} name="q" type="search" maxLength={150} />}</Field>
      <Button type="submit">Search</Button>
    </form>
    {error ? <ErrorState message={error} onRetry={load} /> : !response ? <LoadingState /> : !response.data.length ? <EmptyState title="No matching names" /> :
      <ul className="divide-y divide-border border-y border-border">{response.data.map((item) => <li key={item.id} className="space-y-2 py-3">
        <h2 className="font-heading text-headline-list">{item.fields.find((field) => field.field === "NAME")?.value ?? item.slug}</h2>
        <p>{listingKinds[item.kind]}, {states[item.state]}{item.expiresAt && `, consent until ${formatDateTime(item.expiresAt)}`}</p>
        <div className="flex flex-wrap gap-2">
          {item.state === "DRAFT" && <Button variant="secondary" onClick={() => setSelected(item)}>Edit</Button>}
          {item.state === "LIVE" && <Link className={buttonClass("text")} href={`/directory/listings/${encodeURIComponent(item.slug)}`}>View on website</Link>}
          {item.actions.map((state) => <Button key={state} variant="secondary" disabled={busy} onClick={() => changeState(item, state)}>{actions[state]}</Button>)}
          {(user?.role === "ADMIN" || access.permissions.includes("submission.manage")) &&
            <Button variant="text" onClick={() => void loadRequests(item.slug)}>Change notes</Button>}
        </div>
        {requests?.slug === item.slug && (requests.error ? <ErrorState message={requests.error} onRetry={() => void loadRequests(item.slug)} /> :
          !requests.data ? <LoadingState rows={1} /> : !requests.data.length ? <p>कोई नया संदेश नहीं है।</p> :
            <ul>{requests.data.map((request) => <li key={request.id}><Link href={`/admin/inbox/${request.id}`} className={buttonClass("text")}>{request.title} ({request.reference})</Link></li>)}</ul>)}
      </li>)}</ul>}
    <div className="mt-4 flex gap-2">
      {query.page > 1 && <Button variant="secondary" onClick={() => setQuery({ ...query, page: query.page - 1 })}>Previous page</Button>}
      {response?.hasMore && <Button variant="secondary" onClick={() => setQuery({ ...query, page: query.page + 1 })}>More names</Button>}
    </div>
    <ActionDialog ask={ask} onClose={() => setAsk(null)} />
  </>;
}
