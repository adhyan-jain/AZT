"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { Notice } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorMessage } from "@/lib/api";
import { changes, itemName, itemStates, kinds, move, roles, toDraft, unsure } from "@/lib/desk";
import type { BlockRole, Candidate, CandidateKind } from "@/types/api";

const options = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));

type Props = {
  candidate: Candidate;
  /** The same item as last loaded from the server; missing once it was split or merged away. */
  latest?: Candidate;
  canWork: boolean;
  pageNumber: number;
  onSelectBlock: (id: number, page: number, reveal?: boolean) => void;
  blockId?: number;
  onDirty: (dirty: boolean) => void;
  /** Reload the run and the page. */
  reload: () => Promise<void>;
  onSaved: (c: Candidate) => void;
  onSplit: (parts: Candidate[]) => void;
};

/** One item: its fields and blocks, and what can be done with it. */
export default function DeskItem({ candidate, latest, canWork, pageNumber, onSelectBlock, blockId, onDirty, reload, onSaved, onSplit }: Props) {
  const toast = useToast();
  const [base, setBase] = useState(candidate);
  const [draft, setDraft] = useState(() => toDraft(candidate));
  const [chosen, setChosen] = useState<number[]>([]);
  const [splitting, setSplitting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);

  const patch = changes(toDraft(base), draft);
  const dirty = !!patch;
  const adopt = (c: Candidate) => {
    setBase(c);
    setDraft(toDraft(c));
    setChosen([]);
    setSplitting(false);
  };
  // With nothing typed, a newer version simply replaces what is shown.
  const newer = latest && latest.version > base.version ? latest : null;
  if (newer && !dirty) adopt(newer);

  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  /** The version actions apply to: the newest one the editor has been shown. */
  const current = newer ?? base;
  const gone = !latest;
  const editable = canWork && !gone && current.state === "NEEDS_REVIEW";
  const [chip, stateText] = itemStates[current.state];

  async function send<T>(work: () => Promise<{ data: T }>, done: string, then: (data: T) => void) {
    setBusy(true);
    try {
      const res = await work();
      toast({ message: done });
      then(res.data);
    } catch (err) {
      const moved = err instanceof ApiError && (err.code === "CONFLICT" || err.code === "ILLEGAL_TRANSITION");
      toast({ message: moved ? "इस बीच यह हिस्सा बदल गया। नया रूप देखें।" : errorMessage(err, "यह काम नहीं हो सका।") });
    }
    await reload();
    setBusy(false);
  }

  const save = () =>
    send(
      () => api.patch<{ data: Candidate }>(`/api/candidates/${base.id}`, { expectedVersion: current.version, ...patch }),
      "बदलाव save हो गए हैं।",
      (c) => {
        adopt(c);
        onSaved(c);
      },
    );

  const move_ = (action: "verify" | "exclude" | "reopen", done: string, reason?: string) =>
    send(
      () => api.post<{ data: Candidate }>(`/api/candidates/${base.id}/${action}`, { expectedVersion: current.version, ...(reason && { reason }) }),
      done,
      (c) => {
        // Typed text outlives a change of state.
        if (dirty) setBase({ ...base, state: c.state, version: c.version, flags: c.flags });
        else adopt(c);
        onSaved(c);
      },
    );

  const withReason = (action: "exclude" | "reopen", title: string, text: string, done: string) =>
    setAsk({ title, text, confirm: title, field: { label: "Reason", type: "text" }, run: (reason) => void move_(action, done, reason.slice(0, 1000)) });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={chip}>{stateText}</StatusChip>
        {base.pages.length > 1 && <span className="text-meta">Pages {base.pages.join(", ")} </span>}
        {unsure(base.confidence) && <strong className="text-meta text-gold-ink">Confidence कम है। Photo से मिलाकर देखें।</strong>}
      </div>

      {gone && dirty && (
        <Notice tone="error">
          <p>यह हिस्सा किसी ने बाँट या जोड़ दिया है, इसलिए आपका लिखा सहेजा नहीं जा सकता। ज़रूरत हो तो नीचे से कॉपी कर लें।</p>
          <Button variant="secondary" onClick={() => adopt(base)}>
            Discard my changes
          </Button>
        </Notice>
      )}
      {newer && dirty && (
        <Notice tone="error">
          <p className="font-bold">किसी और ने इस हिस्से को बदल दिया है। आपका लिखा नीचे वैसा ही है।</p>
          <details className="my-2" open>
            <summary className="min-h-11 cursor-pointer py-2">Current version ({itemStates[newer.state][1]})</summary>
            <div className="max-h-60 overflow-y-auto border border-border-dark bg-paper p-2 text-charcoal">
              <p>
                <b>{newer.title || "Untitled"}</b> · {kinds[newer.kind]} · {newer.byline || "No author"}
              </p>
              {newer.blocks.map((b) => (
                <p key={b.id} className="mt-1 whitespace-pre-wrap">
                  <span className="text-meta text-muted">{roles[b.role]}: </span>
                  {b.text}
                </p>
              ))}
            </div>
          </details>
          {newer.state !== "NEEDS_REVIEW" && <p>अपना लिखा सहेजने के लिए पहले इसे दोबारा खोलें।</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!editable} busy={busy} onClick={save}>
              Save my changes
            </Button>
            <Button variant="secondary" onClick={() => adopt(newer)}>
              Discard my changes and reload
            </Button>
          </div>
        </Notice>
      )}

      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Section text</legend>
        <Field label="Title">
          {(p) => <Input {...p} maxLength={300} readOnly={!editable && !dirty} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
        </Field>
        <Field label="Author">
          {(p) => <Input {...p} maxLength={200} readOnly={!editable && !dirty} value={draft.byline} onChange={(e) => setDraft({ ...draft, byline: e.target.value })} />}
        </Field>
        <Field label="Type">
          {(p) => (
            <Select {...p} disabled={!editable} options={options(kinds)} value={draft.kind} onValueChange={(v) => setDraft({ ...draft, kind: v as CandidateKind })} />
          )}
        </Field>

        <h3 className="font-heading text-ui font-bold">Parts in reading order</h3>
        <ol className="flex flex-col gap-4">
          {draft.blocks.map((block, i) => {
            const read = base.blocks.find((b) => b.id === block.id)!;
            const n = i + 1;
            const set = (change: Partial<typeof block>) => setDraft({ ...draft, blocks: draft.blocks.map((b) => (b.id === block.id ? { ...b, ...change } : b)) });
            const doubt = read.source !== "MANUAL" && (read.source === "OCR" || unsure(read.confidence));
            return (
              <li id={"proof-text-" + block.id} key={block.id} className={`flex flex-col gap-2 border bg-paper p-3 ${doubt ? "border-2 border-dashed border-gold-ink" : "border-border-dark"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" aria-pressed={blockId === block.id} onClick={() => onSelectBlock(block.id, read.pageNumber, true)}>
                    Part {n}{read.pageNumber !== pageNumber && " · Page " + read.pageNumber}
                  </Button>
                  {read.detached && <span className="text-meta">फोटो अलग है।</span>}
                  {read.source === "OCR" && <StatusChip status="check">Read from image (OCR)</StatusChip>}
                  {read.source !== "MANUAL" && unsure(read.confidence) && <StatusChip status="check">Low confidence</StatusChip>}
                  <span className="ml-auto flex gap-1">
                    <Button
                      variant="secondary"
                      className="min-w-11 px-2"
                      disabled={!editable || i === 0}
                      aria-label={`Move part ${n} up`}
                      onClick={() => setDraft({ ...draft, blocks: move(draft.blocks, i, -1) })}
                    >
                      <ArrowUp aria-hidden className="size-5" />
                    </Button>
                    <Button
                      variant="secondary"
                      className="min-w-11 px-2"
                      disabled={!editable || n === draft.blocks.length}
                      aria-label={`Move part ${n} down`}
                      onClick={() => setDraft({ ...draft, blocks: move(draft.blocks, i, 1) })}
                    >
                      <ArrowDown aria-hidden className="size-5" />
                    </Button>
                  </span>
                </div>
                <Field label={`Part ${n} role`}>
                  {(p) => <Select {...p} disabled={!editable} options={options(roles)} value={block.role} onValueChange={(v) => set({ role: v as BlockRole })} />}
                </Field>
                <Field label={`Part ${n} text`}>
                  {(p) => (
                    <Textarea
                      {...p}
                      maxLength={20000}
                      rows={Math.min(10, Math.max(2, block.text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 35)), 0)))}
                      readOnly={!editable && !dirty}
                      value={block.text}
                      onFocus={() => onSelectBlock(block.id, read.pageNumber)}
                      onChange={(e) => set({ text: e.target.value })}
                    />
                  )}
                </Field>
                <details>
                  <summary className="min-h-11 cursor-pointer focus-visible:outline">Original text</summary>
                  <p className="whitespace-pre-wrap">{read.transcript || "इस हिस्से का मूल पाठ नहीं है।"}</p>
                </details>
                {splitting && canWork && (current.state === "NEEDS_REVIEW" || current.state === "VERIFIED") && (
                  <Checkbox
                    label={`Select part ${n} to split`}
                    checked={chosen.includes(block.id)}
                    onCheckedChange={(v) => setChosen(v === true ? [...chosen, block.id] : chosen.filter((id) => id !== block.id))}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </fieldset>

      {base.articleId && (
        <Link href={`/admin/articles/${base.articleId}`} className={`${buttonClass("secondary")} self-start`}>
          Open draft
        </Link>
      )}

      {canWork && !gone && (
        <div className="flex flex-col gap-2 border-t border-border-dark pt-3">
          {dirty && <p className="text-meta font-bold">बदलाव अभी सहेजे नहीं गए। बाकी काम के लिए पहले सहेजें।</p>}
          {editable && !newer && dirty && <Button className="self-start" busy={busy} onClick={save}>Save</Button>}
          <details open={splitting || undefined}>
            <summary className="min-h-11 cursor-pointer focus-visible:outline">More text options</summary>
          <div className="flex flex-wrap gap-2">
            {editable && !newer && <Button variant="secondary" disabled={dirty || busy} onClick={() => move_("verify", "जाँच पूरी हो गई है।")}>Finish review</Button>}
            {draft.blocks.length > 1 && (current.state === "NEEDS_REVIEW" || current.state === "VERIFIED") &&
              <Button variant="secondary" disabled={dirty || busy} onClick={() => {
                setSplitting(!splitting);
                setChosen([]);
                if (!splitting) document.getElementById("proof-text-" + draft.blocks[0].id)?.scrollIntoView({ block: "nearest" });
              }}>{splitting ? "Cancel split" : "Split parts"}</Button>}
            {chosen.length > 0 && (
              <Button
                variant="secondary"
                disabled={dirty || busy || chosen.length === draft.blocks.length}
                onClick={() =>
                  send(
                    () => api.post<{ data: Candidate[] }>(`/api/candidates/${base.id}/split`, { expectedVersion: current.version, blockIds: chosen }),
                    "Parts अलग हो गए हैं।",
                    onSplit,
                  )
                }
              >
                Split selected parts ({chosen.length})
              </Button>
            )}
            {(current.state === "VERIFIED" || current.state === "EXCLUDED") && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => withReason("reopen", "Reopen", `“${itemName(current)}” की जाँच फिर होगी।`, "Item फिर से खुल गया है।")}
              >
                Reopen
              </Button>
            )}
            {(current.state === "NEEDS_REVIEW" || current.state === "VERIFIED") && (
              <Button
                variant="danger"
                disabled={dirty || busy}
                onClick={() => withReason("exclude", "Remove", `“${itemName(current)}” से ड्राफ़्ट नहीं बनेगा।`, "Item remove हो गया है।")}
              >
                Remove
              </Button>
            )}
          </div>
          {chosen.length > 0 && <p className="text-meta">बाँटने पर हर भाग का शीर्षक और लेखक उसके अपने खंडों से बनता है। बाद में जाँच लें।</p>}
          {chosen.length > 0 && chosen.length === draft.blocks.length && <p className="text-meta">सभी खंड अलग नहीं हो सकते, कम से कम एक छोड़ें।</p>}
          </details>
        </div>
      )}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
