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
  title: "शीर्षक", excerpt: "सारांश", content: "खबर का पाठ", author: "लेखक",
  featuredImage: "मुख्य तस्वीर", imageAlt: "तस्वीर का विवरण", imageCaption: "तस्वीर का कैप्शन",
  imageCredit: "तस्वीर किसकी है", regionIds: "इलाके", communityIds: "समाज", categoryIds: "विषय", tagIds: "टैग", subjectIds: "जुड़े नाम",
};
const textFields = Object.entries(revisionFields).filter(([value]) => value !== "featuredImage" && !value.endsWith("Ids"))
  .map(([value, label]) => ({ value, label }));
const states = { OPEN: "फैसला बाकी", ACCEPTED: "स्वीकार किया", REJECTED: "अस्वीकार किया", RESOLVED: "निपटाया", OBSOLETE: "पुराना पड़ गया" };
const kinds = [{ value: "COMMENT", label: "टिप्पणी" }, { value: "SUGGESTION", label: "सुझाव" }];
const choices = { ACCEPTED: "स्वीकार करें", REJECTED: "अस्वीकार करें", RESOLVED: "निपटाएँ", OBSOLETE: "पुराना मानें" };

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
    <section aria-label="समीक्षा" className="@container my-6 flex flex-col gap-3 border-t border-border-dark pt-4">
      <h2 className="font-heading text-section">Comments and Suggestions</h2>
      {!article.annotations?.length && <p>अभी कोई टिप्पणी या सुझाव नहीं है।</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {!!article.annotations?.length && <ul className="flex flex-col gap-3">
        {article.annotations.map((a) => (
          <li key={a.id} className="border border-border p-3">
            <p className="font-bold">
              {revisionFields[a.field as keyof Draft]} पर {a.kind === "SUGGESTION" ? "सुझाव" : "टिप्पणी"} ({states[a.state]})
            </p>
            <p className="text-meta">{a.author.name || "समीक्षक"}{a.blocking && ", मंज़ूरी से पहले ज़रूरी"}</p>
            {a.revisionId !== article.working.id && <p className="text-meta">पुरानी प्रति पर</p>}
            {a.quote && <blockquote className="my-2 border-s-2 border-border-dark ps-3">{a.quote}</blockquote>}
            <p className="whitespace-pre-wrap">{a.text}</p>
            {a.kind === "SUGGESTION" && <p className="whitespace-pre-wrap text-meta">नया पाठ {a.replacement || "खाली"}</p>}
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
          <Field label="क्या लिखें">{(p) => <Select {...p} value={suggest ? kind : "COMMENT"} options={suggest ? kinds : kinds.slice(0, 1)} onValueChange={setKind} />}</Field>
          <Field label="किस हिस्से पर">{(p) => <Select {...p} value={field} options={textFields} onValueChange={setField} />}</Field>
          <Field label="चुना हुआ पाठ" help="जैसा लिखा है वैसा ही चिपकाएँ। यह वैकल्पिक है।" error={quoteError}>
            {(p) => <Textarea {...p} rows={2} maxLength={5000} value={quote} onChange={(e) => { setQuote(e.target.value); setQuoteError(""); }} />}
          </Field>
          <Field label="टिप्पणी">{(p) => <Textarea {...p} rows={2} maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          {suggest && kind === "SUGGESTION" && <>
            <Field label="बदले में नया पाठ" help="चुना हुआ पाठ हटाने के लिए खाली छोड़ें।">
              {(p) => <Textarea {...p} rows={2} maxLength={5000} value={replacement} onChange={(e) => setReplacement(e.target.value)} />}
            </Field>
            <Checkbox label="मंज़ूरी से पहले इस सुझाव पर फैसला ज़रूरी है" checked={blocking} onCheckedChange={(v) => setBlocking(v === true)} />
          </>}
          <div><Button type="submit" busy={busy} disabled={!text.trim()}>जोड़ें</Button></div>
        </form>
      )}
    </section>
  );
}
