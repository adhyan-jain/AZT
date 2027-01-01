"use client";

import { Copy, Image as Photo } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/azt/messages";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select, Textarea, controlClass } from "@/components/ui/fields";
import { errorMessage, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { navGroups } from "@/lib/nav";
import { copy, correctionSlug, photoFormats, savedDraft, validateSubmission } from "@/lib/submissions";
import type { Draft, FileField, FormErrors, FormKind, ReceiptCredentials } from "@/lib/submissions";
import { sendSubmission } from "./upload";

const corrections = ["Name or designation", "Date, time or place", "Photo or caption", "Something else"];
const adSizes = ["Full page", "Half page", "Quarter page", "Strip"];
const adShapes = ["h-full w-full", "h-1/2 w-full", "h-1/2 w-1/2", "h-1/6 w-full"];
const topics = navGroups.slice(0, 2).flatMap((group) => group.items.map((item) => ({ label: item.label, value: item.tag ?? item.label })));
const issueOptions = ["Next issue", "Issue after next", "Date not decided"];

type LinkedArticle = { slug: string; title: string; date: string; pages: number[] };

export function FormHeading({ title, intro }: { title: string; intro?: string }) {
  return <header className="mb-7">
    <h1 className="font-heading text-headline-lead" lang="en">{title}</h1>
    {intro && <p className="public-intro mt-2 text-charcoal-light">{intro}</p>}
  </header>;
}

export default function SubmissionForm({ mode, article, listingReference }: { mode: FormKind; article?: LinkedArticle; listingReference?: string }) {
  const [values, setValues] = useState<Draft>(listingReference ? { listingReference } : {});
  const [files, setFiles] = useState<Partial<Record<FileField, File[]>>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<ReceiptCredentials>();
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);
  const startedAt = useRef(0);
  const summary = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const key = `azt:submission:${mode}:${article?.slug ?? listingReference ?? ""}`;
  const labels = copy[mode];
  const kind = mode === "NEWS" && values.kind === "EVENT" ? "EVENT" : mode;

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      startedAt.current = Date.now();
      try {
        setValues({ ...(listingReference ? { listingReference } : {}), ...savedDraft(JSON.parse(sessionStorage.getItem(key) ?? "{}") ?? {}) });
      } catch {}
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, listingReference]);

  useEffect(() => {
    if (receipt || failure || Object.keys(errors).length) summary.current?.focus();
  }, [receipt, failure, errors]);

  function change(field: string, value: string) {
    const next = { ...values, [field]: value, ...(field === "contactPermission" && value === "false" ? { whatsappOk: "false" } : {}) };
    setValues(next);
    try { sessionStorage.setItem(key, JSON.stringify(savedDraft(next))); } catch {}
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress !== null) return;
    const problems = validateSubmission(kind, values, files);
    const articleLink = values.articleSlug ?? article?.slug;
    const slug = correctionSlug(articleLink);
    if (mode === "CORRECTION" && articleLink?.trim() && !slug) problems.articleSlug = "Enter a valid story link or URL.";
    setErrors(problems);
    setFailure("");
    if (Object.keys(problems).length) {
      const relevant = Object.keys(problems).some((field) => field === "voice" || field === "clip");
      if (relevant) form.current?.querySelector("details")?.setAttribute("open", "");
      return;
    }

    let body = values.body ?? "";
    let title = values.title ?? "";
    if (values.topic && mode === "NEWS") body = `Community or topic: ${values.topic}\n\n${body}`;
    if (mode === "CORRECTION") {
      title = article && article.slug === slug ? `Correction: ${article.title}`.slice(0, 240) : "Correction request";
      body = `Issue: ${values.correctionKind}\n\nPrinted: ${values.printed}\n\nCorrect information: ${body}`;
    }
    if (mode === "LISTING") title = "Directory update";
    if (mode === "ADVERTISING") {
      title = `Advertisement: ${values.adSize}`;
      body = `Space: ${values.adSize}\nIssue: ${values.adIssue || "Date not decided"}\n${body}`;
    }
    const data = new FormData();
    for (const [field, value] of Object.entries({
      name: values.name, phone: values.phone, email: values.email, locality: values.locality, eventDate: values.eventDate,
      articleSlug: slug, page: values.page, listingReference: values.listingReference, whatsappOk: values.whatsappOk,
      contactPermission: values.contactPermission, photoPermission: values.photoPermission, consent: values.consent,
      startedAt: String(startedAt.current), kind, title, body, website: new FormData(event.currentTarget).get("website"),
    })) if (typeof value === "string") data.append(field, value);
    for (const [field, selection] of Object.entries(files)) for (const file of selection) data.append(field, file);
    setProgress(0);
    try {
      const result = await sendSubmission(data, setProgress);
      setReceipt(result);
      setValues({});
      setFiles({});
      try { sessionStorage.removeItem(key); } catch {}
    } catch (error) {
      const details = error instanceof ApiError && Array.isArray(error.details) ? error.details as { path: string; message: string }[] : [];
      setErrors(Object.fromEntries(details.filter(({ path }) => path).map(({ path, message }) => [path, message])));
      setFailure(errorMessage(error, "Could not send your submission. Please try again."));
    } finally {
      setProgress(null);
    }
  }

  const text = (name: string, label: string, opts: { help?: string; type?: string; rows?: number; autoComplete?: string; maxLength?: number } = {}) => (
    <Field label={label} help={opts.help} error={errors[name]}>
      {(props) => {
        const common = { ...props, value: values[name] ?? (name === "articleSlug" ? article?.slug ?? "" : ""), maxLength: opts.maxLength, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(name, event.target.value) };
        return opts.rows ? <Textarea {...common} rows={opts.rows} /> : <Input {...common} type={opts.type} autoComplete={opts.autoComplete} />;
      }}
    </Field>
  );

  const checkbox = (field: string, label: string) => (
    <div>
      <label className="flex min-h-11 items-center gap-3">
        <input className="size-6 shrink-0 accent-newspaper-red" type="checkbox" checked={values[field] === "true"}
          onChange={(e) => change(field, String(e.target.checked))} aria-invalid={!!errors[field]} aria-describedby={errors[field] ? `${field}-error` : undefined} />
        {label}
      </label>
      {errors[field] && <p id={`${field}-error`} className="text-meta text-newspaper-red">{errors[field]}</p>}
    </div>
  );

  const fileField = (field: FileField, label: string, help: string, accept: string, picture = false) => (
    <Field label={label} help={picture ? undefined : help} error={errors[field]}>
      {(props) => (
        <div className={picture ? "flex flex-col items-center gap-2 border-2 border-dashed border-control bg-paper px-3 py-6 text-center" : ""}>
          {picture && <Photo aria-hidden className="size-5" />}
          <Input {...props} className={picture ? "peer sr-only focus:ring-0" : ""} type="file" accept={accept}
            multiple={field === "photos" && mode !== "ADVERTISING"}
            onChange={(e) => setFiles({ ...files, [field]: Array.from(e.target.files ?? []) })} />
          {picture && <label htmlFor={props.id} className={buttonClass("secondary", "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-charcoal")}>
            {mode === "ADVERTISING" ? "Choose file" : "Choose photos"}
          </label>}
          {picture && <p className="text-meta text-muted">{help}</p>}
          {!!files[field]?.length && <ul className="mt-1 max-w-full break-all text-meta">{files[field]?.map((file, index) => <li key={index}>{file.name}</li>)}</ul>}
        </div>
      )}
    </Field>
  );

  if (receipt) return (
    <div className="grid gap-4" tabIndex={-1} ref={summary}>
      <Notice tone="success">
        <h2 className="font-bold">{labels.sent}</h2>
        <p>Reference number <strong dir="ltr">{receipt.reference}</strong></p>
        <p>Private code <strong dir="ltr" className="break-all">{receipt.followUpCode}</strong></p>
        <p>Save both carefully. The private code will not be shown again.</p>
      </Notice>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${receipt.reference}\n${receipt.followUpCode}`);
            setCopied("Reference and code copied.");
          } catch { setCopied("Select and copy the reference and code."); }
        }}><Copy aria-hidden className="size-4" /> Copy both</Button>
        <Link href="/submission-status" className={buttonClass("secondary")}>Check status</Link>
        <Link href="/" className={buttonClass("secondary")}>Go to home page</Link>
      </div>
      <p role="status">{copied}</p>
    </div>
  );

  return (
    <form ref={form} className="public-form grid gap-5" onSubmit={submit} noValidate aria-busy={progress !== null}>
      {(failure || !!Object.keys(errors).length) && <div ref={summary} tabIndex={-1}>
        <Notice tone="error">{failure || "Please fix the fields marked in red."}</Notice>
      </div>}
      <fieldset disabled={!ready || progress !== null} className="grid min-w-0 gap-5">
        {mode === "ADVERTISING" && <>
          <fieldset aria-describedby={errors.adSize ? "ad-error" : undefined}>
            <legend className="mb-2 font-bold">How much space do you need?</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {adSizes.map((size, index) => <label key={size} className="cursor-pointer">
                <span aria-hidden className="flex aspect-[3/4] max-w-24 items-end justify-end border border-border-dark bg-paper p-2">
                  <span className={`bg-gold ${adShapes[index]}`} />
                </span>
                <span className="flex min-h-11 items-center gap-2"><input type="radio" name="adSize" checked={values.adSize === size}
                  onChange={() => change("adSize", size)} aria-describedby={errors.adSize ? "ad-error" : undefined} className="size-5 accent-newspaper-red" />{size}</span>
              </label>)}
            </div>
            {errors.adSize && <p id="ad-error" className="text-meta text-newspaper-red">{errors.adSize}</p>}
          </fieldset>
          <Field label="Which issue?">
            {(props) => <Select {...props} value={values.adIssue ?? ""} onValueChange={(value) => change("adIssue", value)} options={issueOptions.map((value) => ({ label: value, value }))} />}
          </Field>
        </>}
        {mode === "CORRECTION" && <>
          {article && values.articleSlug === undefined && !errors.articleSlug ? <section>
            <h2 className="mb-2 text-ui font-bold" lang="en">Story</h2>
            <div className="border-y border-border-dark border-t-2 border-t-charcoal py-2">
              <Link className="inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline" href={`/articles/${encodeURIComponent(article.slug)}`}>{article.title}</Link>
              <p className="text-meta text-muted">{formatDate(article.date)}{article.pages.length ? ` · Printed: page ${article.pages.join(", ")}` : ""}</p>
            </div>
          </section> : text("articleSlug", "Story link (optional)", { maxLength: 500 })}
          {text("page", "Page number (optional)", { maxLength: 6 })}
          <fieldset aria-describedby={errors.correctionKind ? "correction-error" : undefined}>
            <legend className="mb-1 font-bold">What kind of error is it?</legend>
            {corrections.map((value) => <label key={value} className="flex min-h-11 items-center gap-3">
              <input type="radio" name="correctionKind" checked={values.correctionKind === value} onChange={() => change("correctionKind", value)}
                className="size-5 accent-newspaper-red" aria-describedby={errors.correctionKind ? "correction-error" : undefined} />{value}
            </label>)}
            {errors.correctionKind && <p id="correction-error" className="text-meta text-newspaper-red">{errors.correctionKind}</p>}
          </fieldset>
          {text("printed", "What is currently printed?", { rows: 5, maxLength: 4500 })}
          {text("body", "What is the correct information?", { rows: 5, maxLength: 7000 })}
        </>}
        <div className="grid gap-5 sm:grid-cols-2">
          {text("name", mode === "ADVERTISING" ? "Name or organisation" : "Your name", { maxLength: 120, autoComplete: "name" })}
          {text("phone", "Mobile number", { help: mode === "NEWS" ? "Only for verifying the news" : "Provide either a mobile number or an email.", type: "tel", maxLength: 24, autoComplete: "tel" })}
        </div>
        {text("email", "Email", { help: mode === "NEWS" ? "Provide either a mobile number or an email." : undefined, type: "email", maxLength: 254, autoComplete: "email" })}
        {mode === "NEWS" && <>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="What are you sending?">
              {(props) => <select {...props} className={controlClass} value={kind} onChange={(e) => change("kind", e.target.value)}>
                <option value="NEWS">News</option><option value="EVENT">Event</option>
              </select>}
            </Field>
            <Field label="Community or topic">
              {(props) => <Select {...props} value={values.topic ?? ""} onValueChange={(value) => change("topic", value)} placeholder="Select community or topic" options={topics} />}
            </Field>
          </div>
          <div className={kind === "EVENT" ? "grid gap-5 sm:grid-cols-2" : ""}>
            {text("locality", kind === "EVENT" ? "Event venue" : "Area (optional)", { maxLength: 160 })}
            {kind === "EVENT" && text("eventDate", "Event date (optional)", { type: "date" })}
          </div>
        </>}
        {(mode === "NEWS" || mode === "CONTACT") && text("title", "Title", { maxLength: 240 })}
        {mode === "LISTING" && text("listingReference", "Directory name or reference", { maxLength: 240 })}
        {mode !== "CORRECTION" && text("body", mode === "NEWS" ? "What happened, where and when" : mode === "ADVERTISING" ? "More details (optional)" : "What would you like to tell us?", {
          rows: 5, maxLength: 11_000, help: mode === "NEWS" ? "Hindi or English, whichever is easier" : undefined,
        })}
        {(mode === "NEWS" || mode === "ADVERTISING") && fileField("photos", mode === "NEWS" ? "Photos (optional)" : "Ready advertisement (optional)", mode === "NEWS" ? "Up to 6 photos, up to 10 MB each. Send the original photo if possible." : "JPEG, PNG or WebP, up to 10 MB.", photoFormats.join(","), true)}
        {mode === "NEWS" && <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Add voice note or short video</summary>
          <div className="grid gap-4">
            {fileField("voice", "Voice file", "One file, up to 25 MB.", ".webm,.ogg,.oga,.m4a,.mp3,.wav")}
            {fileField("clip", "Short video", "One MP4, up to 60 MB.", ".mp4")}
          </div>
        </details>}
        {(mode === "NEWS" || files.photos?.length) ? checkbox("photoPermission", "I have permission to publish these photos") : null}
        {checkbox("contactPermission", "You may contact me about this")}
        {values.contactPermission === "true" && checkbox("whatsappOk", "You may also contact me on WhatsApp")}
        {checkbox("consent", "I agree to send this information for review")}
        <div hidden><label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      </fieldset>
      {progress !== null && <div className="grid gap-1" role="status">
        <label htmlFor="submission-progress">{progress === 100 ? "Saving your submission…" : `Sending… ${progress}%`}</label>
        <progress id="submission-progress" className="h-2 w-full appearance-none bg-paper [&::-moz-progress-bar]:bg-newspaper-red [&::-webkit-progress-bar]:bg-paper [&::-webkit-progress-value]:bg-newspaper-red" max={100} value={progress} />
      </div>}
      <Button type="submit" disabled={!ready || progress !== null} busy={progress !== null}>{labels.send}</Button>
    </form>
  );
}
