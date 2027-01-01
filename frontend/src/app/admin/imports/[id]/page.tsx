"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import DeskItem from "@/components/admin/desk-item";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import ProofOptions, { type ProofSend } from "@/components/admin/proof-options";
import ProofSource, { PrintCrop, type BoxEdit } from "@/components/admin/proof-source";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip, StatusChip } from "@/components/ui/chip";
import { Checkbox, Field, Select } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorMessage, errorStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { boundStories, canBatch, isActive, itemName, itemStates, openStory, queueItems, runStates } from "@/lib/desk";
import { useUnsaved } from "@/lib/use-unsaved";
import { allows } from "@/lib/workflow";
import type { Candidate, CandidateSummary, Drafted, Run, RunPage } from "@/types/api";

const lists = { stories: "Stories", exceptions: "Needs review", removed: "Ads and removed items" };
type View = keyof typeof lists;
type Problem = { candidateId: number; messageHi: string };

export default function ProofDeskPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { user, access } = useAuth();
  const [run, setRun] = useState<Run | null>(null);
  const [page, setPage] = useState<RunPage | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [error, setError] = useState("");
  const [pageError, setPageError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [view, setView] = useState<View>("stories");
  const [tab, setTab] = useState<"source" | "text">("text");
  const [picked, setPicked] = useState<number>();
  const [saved, setSaved] = useState<Candidate>();
  const [blockId, setBlockId] = useState<number>();
  const [editing, setEditing] = useState<BoxEdit | null>(null);
  const [dirty, setDirty] = useState(false);
  const [merging, setMerging] = useState(false);
  const [tray, setTray] = useState<{ id: number; expectedVersion: number }[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [drafts, setDrafts] = useState<Drafted[]>([]);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const request = useRef(0);
  const pageRequest = useRef(0);
  const locate = useRef<number | undefined>(undefined);
  useUnsaved(dirty || !!editing);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const { data } = await api.get<{ data: Run }>("/api/imports/" + id);
      if (mine !== request.current) return;
      setRun(data);
      setForbidden(false);
      setError("");
    } catch (err) {
      if (mine !== request.current) return;
      setForbidden([403, 404].includes(errorStatus(err) ?? 0));
      setError(errorMessage(err, "प्रूफ़ डेस्क नहीं खुली।"));
    }
  }, [id]);

  const loadPage = useCallback(async () => {
    const mine = ++pageRequest.current;
    try {
      const { data } = await api.get<{ data: RunPage }>("/api/imports/" + id + "/pages/" + pageNumber);
      if (mine !== pageRequest.current) return;
      setPage(data);
      setPageError("");
    } catch (err) {
      if (mine === pageRequest.current) setPageError(errorMessage(err, "यह पेज नहीं खुला।"));
    }
  }, [id, pageNumber]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const hasPages = !!run?.pages.length;
  useEffect(() => { if (hasPages) void Promise.resolve().then(loadPage); }, [hasPages, loadPage]);
  useEffect(() => {
    if (!run || !isActive(run.state)) return;
    const timer = setTimeout(() => { void load(); if (hasPages) void loadPage(); }, 4000);
    return () => clearTimeout(timer);
  }, [run, hasPages, load, loadPage]);

  useEffect(() => {
    const element = locate.current == null ? null : document.getElementById("proof-text-" + locate.current);
    if (element?.getClientRects().length) {
      element.scrollIntoView({ block: "nearest" });
      locate.current = undefined;
    }
  }, [picked, blockId, page, tab]);

  if (forbidden) return <NoAccess />;
  if (!run) return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState />;

  const shown = page?.pageNumber === pageNumber ? page : null;
  const latest = shown?.candidates.find((c) => c.id === picked);
  const stored = saved?.id === picked ? saved : undefined;
  const selected = latest && latest.version >= (stored?.version ?? 0) ? latest : stored;
  const summary = run.candidates.find((c) => c.id === picked);
  const selectedBlock = selected?.blocks.find((b) => b.id === blockId) ?? selected?.blocks.find((b) => b.pageNumber === pageNumber);
  const [chip, stateText] = runStates[run.state];
  const canWork = allows(run.allowedActions, "proof.work") && run.state !== "CANCELLED";
  const canDraft = allows(run.allowedActions, "draft.prepare");
  const canOcr = allows(run.allowedActions, "extraction.run");
  const canLink = user?.role === "ADMIN" || access.permissions.includes("article.classify");
  const canRevise = user?.role === "ADMIN" || access.permissions.includes("draft.edit");
  const draftReady = ["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(run.state);
  const { stories, exceptions, removed } = queueItems(run.candidates);
  const batch = boundStories(stories, skipped);
  const exceptionIndex = exceptions.findIndex((c) => c.id === picked);
  const exception = exceptions[exceptionIndex];
  const unsaved = dirty || !!editing;
  const mayLeave = () => !unsaved || window.confirm("बदलाव सहेजे नहीं गए हैं। उन्हें छोड़ दें?");
  const choosePage = (n: number) => {
    if (n === pageNumber || !run.pages.some((p) => p.pageNumber === n)) return;
    if (editing && !mayLeave()) return;
    if (selected) setSaved(selected);
    setEditing(null);
    setPageError("");
    setPageNumber(n);
  };

  function pick(item: CandidateSummary, full?: Candidate, region?: number) {
    if (item.id !== picked && !mayLeave()) return;
    if (item.id !== picked) {
      setDirty(false);
      setEditing(null);
      setPicked(item.id);
      setBlockId(region);
      setSaved(full);
    } else if (region) setBlockId(region);
    const target = full?.blocks.find((b) => b.id === region)?.pageNumber ?? item.crop?.pageNumber ?? item.pages[0];
    if (target && (region || item.id !== picked || !item.pages.includes(pageNumber))) {
      setPageError("");
      setPageNumber(target);
    }
  }

  function changeView(next: View) {
    if (next === view || !mayLeave()) return;
    setDirty(false);
    setEditing(null);
    setView(next);
    setPicked(undefined);
    setSaved(undefined);
    setBlockId(undefined);
    if (next === "exceptions" && exceptions[0]) {
      setPicked(exceptions[0].id);
      setPageNumber(exceptions[0].crop?.pageNumber ?? exceptions[0].pages[0] ?? pageNumber);
    }
  }

  function nextException(dir: -1 | 1) {
    const next = exceptions[exceptionIndex + dir];
    if (next) pick(next);
  }

  async function act(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    } finally {
      await Promise.all([load(), loadPage()]);
      setBusy(false);
    }
  }

  const send: ProofSend = async (candidate, action, path = "proof") => {
    await act(async () => {
      const { data } = await api.post<{ data: Candidate }>("/api/candidates/" + candidate.id + "/" + path, {
        ...action, expectedVersion: candidate.version,
      });
      setSaved(data);
      setEditing(null);
      const leavesQueue = ["story", "ad"].includes(String(action.action)) || path === "exclude";
      const nearby = exceptions[exceptionIndex + 1] ?? exceptions[exceptionIndex - 1];
      if (leavesQueue && view === "exceptions" && nearby) pick(nearby);
      else if (data.id !== picked) pick(data, data);
      toast({ message: action.action === "ocr" ? "पाठ पढ़ने के लिए भेजा है।" : "बदलाव सहेज लिया।" });
    });
  };

  function makeDrafts() {
    const items = batch;
    void act(async () => {
      setProblems([]);
      setDrafts([]);
      try {
        const response = await api.post<{ data: { drafts: Drafted[] } }>("/api/imports/" + id + "/drafts", { items });
        setDrafts(response.data.drafts);
        toast({ message: "चुनी हुई खबरों की सूची नीचे है।" });
      } catch (err) {
        if (err instanceof ApiError && Array.isArray(err.details)) setProblems(err.details as Problem[]);
        throw err;
      }
    });
  }

  function startMerge(item: CandidateSummary) {
    setMerging(true);
    setTray([{ id: item.id, expectedVersion: item.version }]);
  }

  function merge() {
    void act(async () => {
      const { data } = await api.post<{ data: Candidate }>("/api/candidates/merge", { candidates: tray });
      setMerging(false);
      setTray([]);
      pick(data, data);
      toast({ message: "हिस्से जोड़ दिए।" });
    });
  }

  function reason(item: Candidate, action: "restore" | "exclude") {
    const label = action === "restore" ? "Restore" : "Remove";
    setAsk({ title: label, text: itemName(item), confirm: label, field: { label: "Reason", type: "text" },
      run: (why) => void (action === "restore" ? send(item, { action, reason: why }) : send(item, { reason: why }, action)) });
  }

  const reading = view === "exceptions" ? exception ?? summary : summary;
  const name = (candidateId: number) => {
    const item = run.candidates.find((c) => c.id === candidateId);
    return item ? itemName(item) : String(candidateId);
  };
  const queue = lists[view];

  return (
    <>
      <PageHeader title="Proof desk">
        <StatusChip status={chip}>{stateText}</StatusChip>
        <Link href={"/admin/editions/" + run.editionId} className={buttonClass("secondary")}>Back to issue</Link>
      </PageHeader>
      <div className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        {isActive(run.state) && <Notice tone="info">अभी इस अंक की खबरें निकाली जा रही हैं।</Notice>}
        {(run.state === "FAILED" || run.state === "PARTIAL") && <Notice tone="warning">
          <p>कुछ पेज नहीं पढ़े गए।</p>
          {canOcr && <Button variant="secondary" busy={busy} onClick={() => act(async () => {
            await api.post("/api/imports/" + id + "/retry");
            toast({ message: "बचे पेज फिर से पढ़ने के लिए भेजे हैं।" });
          })}>Read page again</Button>}
        </Notice>}
        <nav aria-label="Proof desk" className="flex flex-wrap gap-2">
          {(Object.keys(lists) as View[]).map((kind) => <FilterChip key={kind} selected={kind === view}
            onClick={() => changeView(kind)}>{lists[kind]}</FilterChip>)}
        </nav>
        <p className="text-meta">
          Not set {run.counts.unresolved} · Possible missing stories {run.proofCounts?.missing ?? 0} · Ads {run.counts.ads} · Privacy check {run.proofCounts?.sensitive ?? 0}
        </p>

        {view === "stories" && <div className="flex flex-wrap items-center gap-3">
          {canDraft ? <Button busy={busy} disabled={!batch.length || unsaved || !draftReady} onClick={makeDrafts}>
            Selected {batch.length} Create story drafts
          </Button> : <Notice tone="warning">आपके पास ड्राफ़्ट बनाने की अनुमति नहीं है।</Notice>}
          {!!exceptions.length && <Button variant="secondary" onClick={() => changeView("exceptions")}>Next review item</Button>}
        </div>}

        {view === "exceptions" && <section aria-label={queue} onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          if (event.target !== event.currentTarget && (event.target as HTMLElement).closest("input, textarea, select, [role=combobox]")) return;
          event.preventDefault();
          nextException(event.key === "ArrowLeft" ? -1 : 1);
        }} tabIndex={0} className="flex flex-col gap-2 focus-visible:outline">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={exceptionIndex <= 0} aria-keyshortcuts="ArrowLeft" onClick={() => nextException(-1)}>Previous item</Button>
            {!!exceptions.length && <span aria-live="polite">{Math.max(0, exceptionIndex + 1)} / {exceptions.length}</span>}
            <Button variant="secondary" disabled={exceptionIndex >= exceptions.length - 1} aria-keyshortcuts="ArrowRight" onClick={() => nextException(1)}>Next review item</Button>
          </div>
          {!reading ? <EmptyState title="No items left to review" /> : <>
            <p className="font-bold">{itemName(reading)}</p>
            <PrintCrop item={reading} fileId={run.editionFileId} large />
            {reading.firstLine && <p>{reading.firstLine}</p>}
            {!!reading.reasons?.length && <ul>{reading.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            {selected && canWork && openStory(selected) && <div className="flex flex-wrap gap-2">
              <Button disabled={busy || unsaved} onClick={() => send(selected, { action: "story" })}>Mark as story</Button>
              <Button variant="secondary" disabled={busy || unsaved} onClick={() => startMerge(selected)}>Join with another story</Button>
              <Button variant="secondary" disabled={busy || unsaved} onClick={() => send(selected, { action: "ad" })}>Mark as ad</Button>
              <Button variant="secondary" disabled={busy || unsaved} onClick={() => reason(selected, "exclude")}>Remove</Button>
            </div>}
          </>}
        </section>}

        {!!drafts.length && <Notice tone="info">
          <p>ड्राफ़्ट वेबसाइट पर प्रकाशित नहीं हुए हैं।</p>
          <ul>{drafts.map((d) => <li key={d.candidateId}>
            {d.articleId ? <Link className="inline-flex min-h-11 items-center underline" href={"/admin/articles/" + d.articleId}>{name(d.candidateId)}</Link> : name(d.candidateId)}
            {" · "}{d.created ? "ड्राफ़्ट बना।" : "मौजूदा खबर मिली।"} {d.missingImages > 0 && d.missingImages + " फोटो जोड़ना बाकी है।"}
          </li>)}</ul>
        </Notice>}
        {!!problems.length && <Notice tone="warning"><ul>{problems.map((p, i) =>
          <li key={i}>{name(p.candidateId)} · {p.messageHi}</li>)}</ul></Notice>}

        {!!run.pages.length && <div className="flex flex-wrap items-end gap-2">
          <Button variant="secondary" disabled={pageNumber <= run.pages[0].pageNumber} onClick={() => choosePage(pageNumber - 1)}>Previous page</Button>
          <Field label="Page">{(p) => <Select {...p} value={String(pageNumber)} onValueChange={(n) => choosePage(Number(n))}
            options={run.pages.map((p) => ({ value: String(p.pageNumber), label: "Page " + p.pageNumber }))} />}</Field>
          <Button variant="secondary" disabled={pageNumber >= run.pages[run.pages.length - 1].pageNumber} onClick={() => choosePage(pageNumber + 1)}>Next page</Button>
        </div>}
        {shown && canWork && ["PARTIAL", "BLOCKED", "REVIEW_READY"].includes(run.state) && <details>
          <summary className="min-h-11 cursor-pointer focus-visible:outline">More options</summary>
          <Button variant="secondary" disabled={busy || unsaved} onClick={() => setAsk({
            title: `Add story from page ${pageNumber}`, text: "छपा शीर्षक और पाठ भरें।", confirm: "Add story",
            field: { label: "Printed headline", type: "text" }, note: { label: "Printed text" },
            run: (title, text) => act(async () => {
              const { data } = await api.post<{ data: Candidate }>(`/api/imports/${run.id}/stories`, { pageNumber, title, text });
              setView("stories");
              setTab("text");
              pick(data, data);
              toast({ message: "खबर जाँच के लिए जोड़ी गई।" });
            }),
          })}>Add story</Button>
        </details>}

        {merging && <section className="border border-border-dark p-3">
          <h2 className="font-heading text-ui font-bold">Join parts</h2>
          <ol className="list-decimal pl-5">{tray.map((c) => <li key={c.id}>{name(c.id)}</li>)}</ol>
          <div className="flex flex-wrap gap-2">
            <Button disabled={tray.length < 2 || unsaved} busy={busy} onClick={merge}>Join selected parts</Button>
            <Button variant="secondary" onClick={() => { setMerging(false); setTray([]); }}>Cancel</Button>
          </div>
        </section>}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,0.82fr)]">
          <div className="flex flex-wrap gap-2 lg:hidden" aria-label="Printed page and story text">
            <FilterChip selected={tab === "source"} onClick={() => setTab("source")}>Printed page</FilterChip>
            <FilterChip selected={tab === "text"} onClick={() => setTab("text")}>Story text</FilterChip>
          </div>
          <section aria-label={"Printed page" + pageNumber} className={tab === "source" ? "lg:sticky lg:top-2" : "hidden lg:sticky lg:top-2 lg:block"}>
            {pageError ? <ErrorState message={pageError} onRetry={loadPage} /> : shown ? <ProofSource key={pageNumber} page={shown}
              selected={picked} blockId={selectedBlock?.id} onSelect={(item, region) => { locate.current = region; pick(item, item, region); }}
              edit={editing} busy={busy} onCancel={() => setEditing(null)}
              onBox={(bbox) => setEditing((prev) => prev && { ...prev, bbox })}
              onSave={() => {
                if (editing && selected) void send(selected, editing.mode === "draw"
                  ? { action: "draw", pageNumber, bbox: editing.bbox }
                  : { action: editing.mode, blockId: editing.blockId, bbox: editing.bbox });
              }} /> : hasPages ? <LoadingState /> : <EmptyState title="Pages unavailable" />}
          </section>

          <section aria-label="Story text" className={(tab === "text" ? "" : "hidden lg:block") + " min-w-0"}>
            {selected ? <>
              <h2 className="mb-2 font-heading text-section">Story text</h2>
              <p className="mb-2 font-bold">{itemName(selected)}</p>
              {view === "removed" && (selected.kind === "AD" || selected.state === "EXCLUDED") && canWork && <Button variant="secondary" disabled={busy || unsaved} onClick={() => reason(selected, "restore")}>Restore</Button>}
              {canWork && <ProofOptions key={selected.id} item={{ ...selected, reasons: summary?.reasons }} block={selectedBlock} stories={stories}
                canOcr={canOcr} canLink={canLink} canRevise={canRevise} disabled={busy || unsaved} send={send} onMerge={() => startMerge(selected)}
                onBox={(value) => {
                  if (value.blockId && selectedBlock) choosePage(selectedBlock.pageNumber);
                  setEditing(value);
                  setTab("source");
                }} />}
              <DeskItem key={selected.id} candidate={selected} latest={selected} canWork={canWork && !busy && !editing}
                pageNumber={pageNumber} blockId={selectedBlock?.id} onSelectBlock={(id, n, reveal) => {
                  setBlockId(id); choosePage(n); if (reveal) setTab("source");
                }}
                onDirty={setDirty} reload={async () => { await Promise.all([load(), loadPage()]); }} onSaved={setSaved}
                onSplit={([rest, part]) => pick(part.pages.includes(pageNumber) ? part : rest, part.pages.includes(pageNumber) ? part : rest)} />
            </> : picked ? <LoadingState /> : <EmptyState title="No story selected" />}
          </section>

          <section aria-label={queue} className={(picked ? "" : "-order-1 lg:order-none ") + "min-w-0"}>
            {view !== "exceptions" && <h2 className="font-heading text-section">{view === "stories" ? "Stories" : "Ads and removed parts"}</h2>}
            {view !== "exceptions" && !(view === "stories" ? stories : removed).length && <EmptyState title={view === "stories" ? "No stories yet" : "No items in this list"} />}
            {(view === "stories" || view === "removed" || merging) && <ul className="flex flex-col gap-2">
              {(view === "removed" ? removed : merging ? [...stories, ...exceptions.filter((c) => c.kind !== "STORY")] : stories).map((item) => (
                <li key={item.id} className="border border-border-dark bg-paper p-2">
                  <button type="button" className="flex min-h-11 w-full items-start gap-2 text-left focus-visible:outline"
                    aria-current={picked === item.id} onClick={() => pick(item, shown?.candidates.find((c) => c.id === item.id))}>
                    <PrintCrop item={item} fileId={run.editionFileId} />
                    <span className="min-w-0">
                      <strong className="block">{itemName(item)}</strong>
                      {item.firstLine && item.title && <span className="block line-clamp-2">{item.firstLine}</span>}
                      <span className="text-meta">Page {item.crop?.pageNumber ?? item.pages[0] ?? "—"} · {item.wordCount ?? 0}  words</span>
                    </span>
                  </button>
                  {item.reasons?.map((r) => <p key={r} className="text-meta">{r}</p>)}
                  {!openStory(item) && <p className="text-meta">{itemStates[item.state][1]}</p>}
                  {view === "stories" && !merging && canDraft && canBatch(item) && <Checkbox label={"Include in draft · " + itemName(item)}
                    checked={!skipped.includes(item.id)} onCheckedChange={(checked) => setSkipped((previous) => checked ? previous.filter((i) => i !== item.id) : [...previous, item.id])} />}
                  {merging && openStory(item) && <Checkbox label={"Select to join · " + itemName(item)} checked={tray.some((c) => c.id === item.id)}
                    onCheckedChange={(checked) => setTray((previous) => checked ? [...previous, { id: item.id, expectedVersion: item.version }] : previous.filter((c) => c.id !== item.id))} />}
                </li>
              ))}
            </ul>}
          </section>
        </div>
      </div>
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}
