"use client";

import { useState } from "react";
import { Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select, Textarea } from "@/components/ui/fields";
import { errorMessage } from "@/lib/api";
import { allows } from "@/lib/workflow";
import type { AdminArticle, AnnotationState, Draft } from "@/types/api";
import type { AssignmentWrite } from "./assignments";

export const revisionFields: Record<keyof Draft, string> = {
  title: "Title", excerpt: "Summary", content: "Story text", author: "Author",
  featuredImage: "Main photo", imageAlt: "Image description", imageCaption: "Photo caption",
  imageCredit: "Photo credit", regionIds: "Regions", communityIds: "Community", categoryIds: "Category", tagIds: "Tags", subjectIds: "Linked names",
};
const textFields = Object.entries(revisionFields).filter(([value]) => value !== "featuredImage" && !value.endsWith("Ids"))
  .map(([value, label]) => ({ value, label }));
const states = { OPEN: "Pending", ACCEPTED: "Accepted", REJECTED: "Rejected", RESOLVED: "Resolved", OBSOLETE: "Out of date" };
const kinds = [{ value: "COMMENT", label: "Comment" }, { value: "SUGGESTION", label: "Suggestion" }];
const choices = { ACCEPTED: "Accept", REJECTED: "Reject", RESOLVED: "Resolve", OBSOLETE: "Mark out of date" };

export default function StoryReview({ article, write }: { article: AdminArticle; write: AssignmentWrite }) {
  const [selectedKind, setKind] = useState("COMMENT");
  const [field, setField] = useState("title");
  const [quote, setQuote] = useState("");
  const [text, setText] = useState("");
  const [replacement, setReplacement] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quoteError, setQuoteError] = useState("");
  const path = `/api/articles/${article.id}/annotations`;
  const annotate = allows(article.allowedActions, "revision.annotate");
  const resolve = allows(article.allowedActions, "suggestion.resolve");
  const suggest = ["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED"].includes(article.working.state);
  const kind = suggest ? selectedKind : "COMMENT";

  async function send(url: string, data: object, adding = false) {
    setBusy(true);
    setError("");
    setQuoteError("");
    try {
      await write(url, data);
      if (adding) { setQuote(""); setText(""); setReplacement(""); setBlocking(false); }
    } catch (err) {
      const message = errorMessage(err, "बदलाव नहीं सहेजा जा सका।");
      if (adding && quote) setQuoteError(message);
      else setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Review" className="@container my-6 flex flex-col gap-3 border-t border-border-dark pt-4">
      <h2 className="font-heading text-section">Comments and suggestions</h2>
      {!article.annotations?.length && <p>अभी कोई टिप्पणी या सुझाव नहीं है।</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {!!article.annotations?.length && <ul className="flex flex-col gap-3">
        {article.annotations.map((a) => (
          <li key={a.id} className="border border-border p-3">
            <p className="font-bold">
              {revisionFields[a.field as keyof Draft]} on {a.kind === "SUGGESTION" ? "Suggestion" : "Comment"} ({states[a.state]})
            </p>
            <p className="text-meta">{a.author.name || "Reviewer"}{a.blocking && ", required for approval"}</p>
            {a.revisionId !== article.working.id && <p className="text-meta">Previous revision</p>}
            {a.quote && <blockquote className="my-2 border-s-2 border-border-dark ps-3">{a.quote}</blockquote>}
            <p className="whitespace-pre-wrap">{a.text}</p>
            {a.kind === "SUGGESTION" && <p className="whitespace-pre-wrap text-meta">New text {a.replacement || "Empty"}</p>}
            {resolve && a.state === "OPEN" && (
              <div className="mt-2 flex flex-wrap gap-2">
                {(a.kind === "COMMENT" ? ["RESOLVED"] : ["ACCEPTED", "REJECTED", "OBSOLETE"]).map((value) => {
                  const state = value as Exclude<AnnotationState, "OPEN">;
                  if (state === "ACCEPTED" && (!allows(article.allowedActions, "draft.edit") || a.revisionId !== article.working.id)) return null;
                  return <Button key={state} variant="secondary" disabled={busy} onClick={() => void send(`${path}/${a.id}/decision`, { state })}>{choices[state]}</Button>;
                })}
              </div>
            )}
          </li>
        ))}
      </ul>}
      {annotate && (
        <form className="grid gap-3 @lg:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(path, { revisionId: article.working.id, kind, field,
            text, quote: quote || undefined, replacement: kind === "SUGGESTION" ? replacement : undefined,
            blocking: kind === "SUGGESTION" && blocking }, true);
        }}>
          <Field label="Note type">{(p) => <Select {...p} value={suggest ? kind : "COMMENT"} options={suggest ? kinds : kinds.slice(0, 1)} onValueChange={setKind} />}</Field>
          <Field label="Field">{(p) => <Select {...p} value={field} options={textFields} onValueChange={setField} />}</Field>
          <Field label="Selected text" help="जैसा लिखा है वैसा ही चिपकाएँ। यह वैकल्पिक है।" error={quoteError}>
            {(p) => <Textarea {...p} rows={2} maxLength={5000} value={quote} onChange={(e) => { setQuote(e.target.value); setQuoteError(""); }} />}
          </Field>
          <Field label="Comment">{(p) => <Textarea {...p} rows={2} maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          {suggest && kind === "SUGGESTION" && <>
            <Field label="Replacement text" help="चुना हुआ पाठ हटाने के लिए खाली छोड़ें।">
              {(p) => <Textarea {...p} rows={2} maxLength={5000} value={replacement} onChange={(e) => setReplacement(e.target.value)} />}
            </Field>
            <Checkbox label="Require a decision before approval" checked={blocking} onCheckedChange={(v) => setBlocking(v === true)} />
          </>}
          <div><Button type="submit" busy={busy} disabled={!text.trim()}>Add</Button></div>
        </form>
      )}
    </section>
  );
}
