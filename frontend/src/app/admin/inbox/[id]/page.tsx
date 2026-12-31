"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { InboxState, rowAssignee, staffName, type Assignee, type InboxRow } from "@/components/admin/inbox-shared";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { formatDate } from "@/lib/issues";
import { actions, kinds, transitionLabels, type Action, type Message, type Transition } from "@/lib/submissions";

type Item = InboxRow & {
  version: number;
  name: string | null; phone: string | null; email: string | null;
  body: string; locality: string | null; eventDate: string | null; page: number | null; listingReference: string | null;
  whatsappOk: boolean; contactPermission: boolean; consentAt: string; consentText: string;
  redactedAt: string | null;
  article: { slug: string } | null; convertedArticle: { id: number } | null; duplicateOfId: number | null;
  messages: (Message & { id: number })[];
  attachments: { id: number; contentType: string; size: number }[];
  actions: (Action | "transition")[]; transitions: Transition[]; conversionWhy: string | null; assignees: Assignee[];
};
type Choice = Action | Transition;
const dateTime = { dateStyle: "medium", timeStyle: "short" } as const;
const reasons: Choice[] = ["duplicate", "reopen", "redact", "RESOLVED", "SPAM", "REJECTED"];
const threadLabel = { FROM_SENDER: "पाठक का जवाब", TO_SENDER: "पाठक से पूछा", INTERNAL: "निजी टिप्पणी" };

const label = (choice: Choice) => actions[choice as Action] ?? transitionLabels[choice as Transition];
function nextAction(item: Item): Choice | undefined {
  const order: Choice[] = ["reopen", "SCREENING", "assign", "VERIFYING", "convert", "RESOLVED", "request-details"];
  const available = [...item.actions, ...item.transitions];
  if (item.state === "ASSIGNED" || item.state === "NEEDS_DETAILS") order.unshift("VERIFYING");
  if (item.state === "VERIFYING") order.unshift("convert", "RESOLVED");
  return order.find((choice) => available.includes(choice));
}

export default function InboxDetailPage() {
  const { id } = useParams<{ id: string }>();
  const url = `/api/admin/submissions/${encodeURIComponent(id)}`;
  const [item, setItem] = useState<Item>();
  const [loadFailure, setLoadFailure] = useState<unknown>();
  const [revision, setRevision] = useState(0);
  const [choice, setChoice] = useState<Choice>();
  const [fields, setFields] = useState({ assignee: "", reason: "", text: "", reference: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const actionForm = useRef<HTMLFormElement>(null);

  function reload() {
    setLoadFailure(undefined);
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    api.get<{ data: Item }>(url, { signal: controller.signal, stay: true }).then(
      ({ data }) => { if (!controller.signal.aborted) { setItem(data); setConflict(false); } },
      (failure) => { if (!controller.signal.aborted) setLoadFailure(failure); },
    );
    return () => controller.abort();
  }, [url, revision]);

  function choose(action: Choice) {
    setChoice(action);
    setFields({ assignee: item?.assignedToId ? String(item.assignedToId) : "", reason: "", text: "", reference: "" });
    setError("");
    setInvalid(false);
    requestAnimationFrame(() => actionForm.current?.focus());
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    if (!item || !choice || busy || conflict) return;
    const fieldsRequired = (choice === "assign" && !fields.assignee) || (choice === "duplicate" && !fields.reference.trim())
      || (reasons.includes(choice) && !fields.reason.trim()) || (["note", "request-details"].includes(choice) && !fields.text.trim());
    if (fieldsRequired) return setInvalid(true);
    const transition = item.transitions.includes(choice as Transition);
    const payload = {
      expectedVersion: item.version,
      ...(transition ? { state: choice } : {}),
      ...(fields.assignee ? { assignedToId: Number(fields.assignee) } : {}),
      ...(fields.reason.trim() ? { reason: fields.reason } : {}),
      ...(fields.text.trim() ? { text: fields.text } : {}),
      ...(fields.reference.trim() ? { reference: fields.reference } : {}),
    };
    setError("");
    setSuccess("");
    setBusy(true);
    let saved = false;
    try {
      await api.post(`${url}/${transition ? "transition" : choice}`, payload, { stay: true });
      saved = true;
      setChoice(undefined);
      setSuccess("बदलाव सहेज लिया गया।");
      const { data } = await api.get<{ data: Item }>(url, { stay: true });
      setItem(data);
    } catch (failure) {
      const status = errorStatus(failure);
      const version = status === 409 && (failure as { details?: { currentVersion?: number } }).details?.currentVersion !== undefined;
      if (status === 404 || status === 401 || status === 403) setLoadFailure(failure);
      else if (saved) {
        setConflict(true);
        setError("बदलाव सहेजा गया। नई जानकारी लोड नहीं हो सकी।");
      } else {
        setConflict(version);
        setError(errorMessage(failure, "बदलाव सहेजा नहीं जा सका। फिर कोशिश करें।"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (errorStatus(loadFailure) === 403 || errorStatus(loadFailure) === 401) return <NoAccess />;
  if (errorStatus(loadFailure) === 404) return <EmptyState title="संदेश नहीं मिला" text={success || undefined}>
    <Link href="/admin/inbox" className={buttonClass("secondary")}>संदेशों की कतार</Link>
  </EmptyState>;
  if (loadFailure) return <ErrorState message={errorMessage(loadFailure, "संदेश लोड नहीं हो सका।")} onRetry={reload} />;
  if (!item) return <LoadingState />;

  const next = nextAction(item);
  const other = [...item.transitions, ...item.actions.filter((action) => action !== "transition")]
    .filter((action) => action !== next) as Choice[];
  const voice = (type: string) => type.startsWith("audio/");
  const fileLabel = (file: Item["attachments"][number], index: number) => file.contentType.startsWith("image/") ? `तस्वीर ${index + 1}` : voice(file.contentType) ? "आवाज़ की फ़ाइल" : "वीडियो";
  const fieldError = (value: string) => invalid && !value.trim() ? "यह भरना ज़रूरी है।" : undefined;
  const values = [
    ["संदर्भ", item.reference], ["प्रकार", kinds[item.kind]], ["किसके पास", rowAssignee(item)],
    ["मिला", formatDate(item.createdAt, dateTime)], ["इलाका", item.locality], ["तारीख", item.eventDate && formatDate(item.eventDate)],
    ["पृष्ठ", item.page], ["निर्देशिका का संदर्भ", item.listingReference],
  ];

  return <div className="grid gap-5">
    <Link className="inline-flex min-h-11 items-center justify-self-start text-newspaper-red underline underline-offset-4" href="/admin/inbox">पाठक संदेश</Link>
    <PageHeader title={item.title}><InboxState state={item.state} /></PageHeader>
    {success && <Notice tone="success">{success}</Notice>}
    {error && <Notice tone="error" action={conflict ? <Button variant="secondary" onClick={reload}>नई जानकारी देखें</Button> : undefined}>{error}</Notice>}
    <section className="grid gap-3 border-b border-border-dark pb-5">
      <h2 className="font-heading text-section">अगला काम</h2>
      <div className="flex flex-wrap gap-2">
        {next && <Button disabled={busy || conflict} onClick={() => choose(next)}>{label(next)}</Button>}
        {item.convertedArticle && <Link href={`/admin/articles/${item.convertedArticle.id}`} className={buttonClass("secondary")}>मसौदा खोलें</Link>}
      </div>
      {item.conversionWhy && !item.convertedArticle && <p className="text-muted">मसौदा रुका है · {item.conversionWhy}</p>}
      {other.length > 0 && <div className="flex flex-wrap gap-2">{other.map((action) => <Button key={action}
        variant={action === "redact" ? "danger" : "secondary"} disabled={busy || conflict} onClick={() => choose(action)}>{label(action)}</Button>)}</div>}
      {choice && <form ref={actionForm} tabIndex={-1} onSubmit={run} noValidate className="grid max-w-xl gap-3 border border-border-dark bg-paper p-4">
        <h3 className="font-bold">{label(choice)}</h3>
        {choice === "redact" && <p>नाम, मोबाइल, ईमेल और निजी फ़ाइलें हट जाएँगी। यह बदलाव वापस नहीं लिया जा सकता।</p>}
        {choice === "request-details" && <p>पाठक अपना संदर्भ और निजी कोड डालकर यह सवाल देख सकते हैं।</p>}
        {choice === "duplicate" && <Field label="मूल संदेश की संदर्भ संख्या" error={fieldError(fields.reference)}>
          {(p) => <Input {...p} value={fields.reference} maxLength={40} onChange={(e) => setFields({ ...fields, reference: e.target.value })} />}
        </Field>}
        {choice === "assign" && <Field label="किसे सौंपें" error={fieldError(fields.assignee)}>
          {(p) => <Select {...p} value={fields.assignee} options={item.assignees.map((user) => ({ value: String(user.id), label: staffName(user) }))}
            onValueChange={(assignee) => setFields({ ...fields, assignee })} />}
        </Field>}
        {reasons.includes(choice) && <Field label="कारण" error={fieldError(fields.reason)}>
          {(p) => <Textarea {...p} rows={3} maxLength={2000} value={fields.reason} onChange={(e) => setFields({ ...fields, reason: e.target.value })} />}
        </Field>}
        {(choice === "request-details" || choice === "note") && <Field label={choice === "note" ? "निजी टिप्पणी" : "क्या जानकारी चाहिए"} error={fieldError(fields.text)}>
          {(p) => <Textarea {...p} rows={4} maxLength={4000} value={fields.text} onChange={(e) => setFields({ ...fields, text: e.target.value })} />}
        </Field>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy} disabled={busy || conflict}>पुष्टि करें</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setChoice(undefined)}>रहने दें</Button>
        </div>
      </form>}
    </section>
    <section className="grid gap-3">
      <h2 className="font-heading text-section">भेजी गई जानकारी</h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        {values.filter(([, value]) => value !== null).map(([key, value]) => <div key={key}><dt className="text-meta text-muted">{key}</dt><dd>{value}</dd></div>)}
      </dl>
      {item.article && <Link href={`/articles/${encodeURIComponent(item.article.slug)}`} className="inline-flex min-h-11 items-center text-newspaper-red underline">जिस खबर में सुधार बताया</Link>}
      {item.duplicateOfId && <Link href={`/admin/inbox/${item.duplicateOfId}`} className="inline-flex min-h-11 items-center text-newspaper-red underline">मूल संदेश देखें</Link>}
      <p className="whitespace-pre-wrap break-words border border-border-dark bg-paper p-4">{item.body}</p>
    </section>
    <section className="grid gap-3">
      <h2 className="font-heading text-section">निजी संपर्क</h2>
      {item.redactedAt ? <p>निजी जानकारी हटा दी गई है।</p> : <div className="space-y-2">
        <p>{item.name}</p>
        {item.phone && <p>मोबाइल · <span dir="ltr">{item.phone}</span></p>}
        {item.email && <p className="break-all">ईमेल · <span dir="ltr">{item.email}</span></p>}
        <p>{item.contactPermission ? "संपर्क की अनुमति है।" : "संपर्क की अनुमति नहीं है।"}{item.whatsappOk ? " WhatsApp की अनुमति है।" : ""}</p>
        <p className="text-meta text-muted">फ़ॉर्म की सहमति · {formatDate(item.consentAt, dateTime)}</p>
      </div>}
    </section>
    <section className="grid gap-3">
      <h2 className="font-heading text-section">फ़ाइलें</h2>
      {item.attachments.length ? <ul className="grid gap-3 sm:grid-cols-2">
        {item.attachments.map((file, index) => {
          const path = `${url}/attachments/${file.id}`;
          const name = fileLabel(file, index);
          return <li key={file.id} className="grid gap-2 border border-border-dark bg-paper p-3">
            {file.contentType.startsWith("image/") && <Image src={path} alt={name} unoptimized width={400} height={250} className="h-auto max-h-72 w-auto object-contain" />}
            {voice(file.contentType) && <audio controls preload="none" src={path} aria-label={name} className="w-full" />}
            <a href={path} download className="inline-flex min-h-11 items-center text-newspaper-red underline">{name} डाउनलोड करें</a>
          </li>;
        })}
      </ul> : <p className="text-muted">कोई फ़ाइल नहीं है।</p>}
    </section>
    <section className="grid gap-3">
      <h2 className="font-heading text-section">बातचीत और टिप्पणियाँ</h2>
      {item.messages.length ? <ol className="grid gap-3">{item.messages.map((message) => <li key={message.id}
        className={`border border-border-dark p-4 ${message.direction === "INTERNAL" ? "bg-cream-dark" : "bg-paper"}`}>
        <p className="text-meta font-semibold">{threadLabel[message.direction]} · {formatDate(message.createdAt, dateTime)}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">{message.text}</p>
      </li>)}</ol> : <p className="text-muted">अभी कोई बातचीत नहीं हुई है।</p>}
    </section>
  </div>;
}
