"use client";

import { diffWords } from "diff";
import { useEffect, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { itemName, openStory, roles } from "@/lib/desk";
import type { Block, Candidate, CandidateSummary, ProofDetails } from "@/types/api";
import type { BoxEdit } from "./proof-source";

export type ProofSend = (candidate: Candidate, action: Record<string, unknown>, path?: string) => Promise<void>;

export default function ProofOptions({ item, block, stories, canOcr, canLink, canRevise, disabled, send, onBox, onMerge }: {
  item: Candidate; block?: Block; stories: CandidateSummary[]; canOcr: boolean; canLink: boolean; canRevise: boolean;
  disabled: boolean; send: ProofSend; onBox: (edit: BoxEdit) => void; onMerge: () => void;
}) {
  const [details, setDetails] = useState<ProofDetails | null>(null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [target, setTarget] = useState("");
  const active = details?.ocr?.status === "QUEUED" || details?.ocr?.status === "RUNNING";

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () => {
      api.get<{ data: ProofDetails }>("/api/candidates/" + item.id + "/proof").then(({ data }) => {
        if (stopped) return;
        setDetails(data);
        setError("");
        if (data.ocr?.status === "QUEUED" || data.ocr?.status === "RUNNING") timer = setTimeout(load, 2500);
      }).catch((err) => { if (!stopped) setError(errorMessage(err, "इस हिस्से की जानकारी नहीं मिली।")); });
    };
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [item.id, item.version]);

  const withReason = (title: string, run: (reason: string) => void) =>
    setAsk({ title, text: "एक छोटी वजह लिखें।", confirm: title, field: { label: "Reason", type: "text" }, run });
  const editable = item.state === "NEEDS_REVIEW";
  const decisions: Record<string, string> = { separate: "पहले अलग रखा गया।", ignore: "पहले छोड़ दिया गया।", link: "पहले खबर से जोड़ा गया।", revision: "पहले नया ड्राफ़्ट बना।" };
  const destinations = stories.filter((s) => s.id !== item.id && s.state === "NEEDS_REVIEW");

  return (
    <>
      {!!item.flags?.length && <Notice tone={item.flags.some((flag) => flag.critical && !flag.resolution) ? "warning" : "info"}>
        <ul className="flex flex-col gap-1">
          {item.flags.map((f, i) => <li key={f.code + i}>
            <p>{f.messageHi || "इस हिस्से को छपे पेज से मिलाएँ।"} {f.page && "Page " + f.page + "।"}</p>
            {f.resolution && <p className="text-meta">जाँच पूरी। {f.resolution}</p>}
            {f.critical && !f.resolution &&
              <Button variant="secondary" disabled={disabled} onClick={() => withReason("Finish review",
                (reason) => void send(item, { action: "resolve", code: f.code, reason }))}>Finish review</Button>}
          </li>)}
        </ul>
      </Notice>}
      {active && <p role="status">इस हिस्से का पाठ पढ़ा जा रहा है।</p>}
      {details?.ocr && !active && <Notice tone={details.ocr.status === "SUCCEEDED" ? "info" : "warning"}>
        {details.ocr.status === "SUCCEEDED" && details.ocr.result?.text ? <>
          <p className="whitespace-pre-wrap">{details.ocr.result.text}</p>
          {details.ocr.usable ? <Button variant="secondary" disabled={disabled || !canOcr} onClick={() =>
            void send(item, { action: "apply-ocr", blockId: details.ocr!.blockId, jobId: details.ocr!.id })}>Use this text</Button> :
            <p>हिस्सा बदल गया है। इसका पाठ फिर पढ़ें।</p>}
        </> : <p>इस हिस्से से नया पाठ नहीं मिला।</p>}
      </Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <details>
        <summary className="min-h-11 cursor-pointer focus-visible:outline">More options</summary>
        <div className="flex flex-wrap gap-2">
          {details?.undo && <Button variant="secondary" disabled={disabled} onClick={() =>
            void send(item, { action: "undo" })}>Undo last change</Button>}
          {openStory(item) && <Button variant="secondary" disabled={disabled} onClick={onMerge}>Join parts</Button>}
          {editable && <Button variant="secondary" disabled={disabled} onClick={() =>
            onBox({ mode: "draw", bbox: [0.1, 0.1, 0.3, 0.2] })}>Add box</Button>}
          {editable && block && <>
            <Button variant="secondary" disabled={disabled} onClick={() => onBox({ mode: "box", bbox: block.bbox, blockId: block.id })}>Edit box</Button>
            <Button variant="secondary" disabled={disabled} onClick={() =>
              onBox({ mode: "crop", bbox: block.bbox, original: block.bbox, blockId: block.id })}>Split box</Button>
            {block.role === "IMAGE" && !block.detached && <Button variant="secondary" disabled={disabled} onClick={() =>
              void send(item, { action: "detach", blockId: block.id })}>Detach photo</Button>}
            {canOcr && <Button variant="secondary" disabled={disabled || active} onClick={() =>
              void send(item, { action: "ocr", blockId: block.id })}>Read this part again</Button>}
          </>}
          {editable && item.kind === "STORY" && <Button variant="secondary" disabled={disabled} onClick={() =>
            void send(item, { action: "ad" })}>Mark as ad</Button>}
        </div>
        {editable && block && destinations.length > 0 && <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          const other = destinations.find((s) => String(s.id) === target);
          if (other) void send(item, { action: "relink", blockId: block.id, targetId: other.id, targetVersion: other.version });
        }}>
          <Field label={roles[block.role] + "Destination story"}>{(p) => <Select {...p} value={target} onValueChange={setTarget}
            disabled={disabled} options={destinations.map((s) => ({ value: String(s.id), label: itemName(s) }))} />}</Field>
          <Button variant="secondary" type="submit" disabled={!target || disabled}>Move part</Button>
        </form>}
        {item.kind === "STORY" && item.state === "VERIFIED" && canLink && <Button variant="secondary" disabled={disabled} onClick={() =>
          setAsk({ title: "Link to existing story", text: "इस अंक के पेज उस खबर से जुड़ेंगे।", confirm: "Link to existing story",
            field: { label: "Story ID", type: "number" },
            run: (value) => void send(item, { articleId: Number(value) }, "link") })}>Link to existing story</Button>}
      </details>
      {!!details?.matches.length && <section className="flex flex-col gap-2">
        <h3 className="font-heading text-ui font-bold">Matching stories</h3>
        {details.matches.map((match, i) => <details key={i} className="border border-border-dark p-2">
          <summary className="min-h-11 cursor-pointer focus-visible:outline">{match.editor?.title || match.original?.title || "Previous part"}</summary>
          {match.earlierDecision && <p className="text-meta">{decisions[match.earlierDecision]}</p>}
          <div className="grid gap-2 lg:grid-cols-3">
            {([
              ["Old Extraction", match.original],
              ["Editor’s Version", match.editor],
              ["New Extraction", details.current],
            ] as const).map(([label, data], column) => (
              <div key={label} className="min-w-0">
                <h4 className="font-bold">{label}</h4>
                <p><ComparedText base={column ? match.original?.title : null} text={data?.title} /></p>
                <p className="max-h-64 overflow-auto whitespace-pre-wrap"><ComparedText base={column ? match.original?.text : null} text={data?.text} /></p>
              </div>
            ))}
          </div>
          {match.articleId && canLink && item.state === "VERIFIED" && <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={disabled} onClick={() =>
              void send(item, { articleId: match.articleId, articleVersion: match.articleVersion }, "link")}>Link to existing story</Button>
            {canRevise && <Button variant="secondary" disabled={disabled} onClick={() => void send(item, {
              decision: "revision", articleId: match.articleId, articleVersion: match.articleVersion, priorId: match.priorId,
            }, "reconcile")}>Create draft</Button>}
          </div>}
          {match.articleId && canLink && item.state === "NEEDS_REVIEW" && <p className="text-meta">जोड़ने से पहले खबर की जाँच पूरी करें।</p>}
        </details>)}
      </section>}
      {openStory(item) && item.kind === "STORY" && (!!details?.matches.length || item.reasons?.includes("मिलती खबर देखें।")) &&
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={disabled} onClick={() => withReason("Keep as separate story",
            (reason) => void send(item, { decision: "separate", reason }, "reconcile"))}>Keep as separate story</Button>
          <Button variant="secondary" disabled={disabled} onClick={() => withReason("Skip this part",
            (reason) => void send(item, { decision: "ignore", reason }, "reconcile"))}>Skip this part</Button>
        </div>}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

const segmenter = new Intl.Segmenter("hi", { granularity: "word" });

function ComparedText({ base, text }: { base?: string | null; text?: string | null }) {
  if (!text) return "पाठ नहीं है।";
  if (!base) return text;
  return diffWords(base, text, { intlSegmenter: segmenter, timeout: 80 })?.map((part, i) =>
    part.added ? <ins key={i} className="bg-cream-dark font-semibold">{part.value}</ins> :
    part.removed ? <del key={i} className="text-newspaper-red">{part.value}</del> : part.value) ?? text;
}
