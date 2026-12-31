"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import DeskItem from "@/components/admin/desk-item";
import { EmptyState, ErrorState, LoadingState, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip, StatusChip } from "@/components/ui/chip";
import { Checkbox } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorMessage, getImageUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isActive, itemName, itemStates, kinds, missingPhotos, pageStates, runStates, unsure } from "@/lib/desk";
import { allows } from "@/lib/workflow";
import { useUnsaved } from "@/lib/use-unsaved";
import type { Candidate, CandidateKind, Drafted, Run, RunPage } from "@/types/api";

/** Kind is told by border style and a written label, never by colour alone. */
const borders: Record<CandidateKind, string> = { STORY: "border-solid", AD: "border-dashed", NOTICE: "border-double", UNCERTAIN: "border-dotted" };

type Problem = { candidateId: number; message: string; messageHi?: string };

export default function ProofDeskPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { user, access } = useAuth();
  const [run, setRun] = useState<Run | null>(null);
  const [page, setPage] = useState<RunPage | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Candidate | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tray, setTray] = useState<{ id: number; version: number; name: string }[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [missing, setMissing] = useState<Drafted[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef(0);
  useUnsaved(dirty);

  const load = useCallback(() => {
    const mine = ++request.current;
    // A slower, older answer must not replace a newer one.
    return Promise.all([api.get<{ data: Run }>(`/api/imports/${id}`), api.get<{ data: RunPage }>(`/api/imports/${id}/pages/${pageNumber}`)]).then(
      ([r, p]) => {
        if (mine !== request.current) return;
        setRun(r.data);
        setPage(p.data);
        setError("");
      },
      (err) => {
        if (mine === request.current) setError(errorMessage(err, "प्रूफ़ डेस्क लोड नहीं हुई।"));
      },
    );
  }, [id, pageNumber]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!run || !isActive(run.state)) return;
    const t = setTimeout(load, 4000);
    return () => clearTimeout(t);
  }, [run, load]);

  const focusItem = () => setTimeout(() => heading.current?.focus(), 0);
  const mayLeave = () => !dirty || window.confirm("आपके बदलाव सहेजे नहीं गए हैं। उन्हें छोड़ दें?");

  if (!run) return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState />;

  const can = (permission: string) => allows(run.allowedActions, permission);
  const shown = page?.pageNumber === pageNumber ? page : null;
  const items = shown?.candidates ?? [];
  const latest = picked ? items.find((c) => c.id === picked.id) : undefined;
  const canWork = can("proof.work") && run.state !== "CANCELLED";
  const canLink = user?.role === "ADMIN" || access.permissions.includes("article.classify");
  const failed = run.pages.filter((p) => p.state === "FAILED").map((p) => p.pageNumber);
  const [chip, stateText] = runStates[run.state];
  const stories = run.candidates.filter((c) => c.kind === "STORY" && c.state === "VERIFIED");
  const chosenStories = stories.filter((c) => !skipped.includes(c.id));
  const drafted = run.candidates.filter((c) => c.state === "DRAFT_CREATED" || c.state === "LINKED");
  const nameOf = (cid: number) => {
    const c = run.candidates.find((x) => x.id === cid);
    return c ? itemName(c) : String(cid);
  };

  function goTo(n: number) {
    if (n === pageNumber) return;
    // An item that runs onto the next page stays open with what was typed.
    if (!picked?.pages.includes(n)) {
      if (!mayLeave()) return;
      setPicked(null);
    }
    setPageNumber(n);
  }

  function select(c: Candidate) {
    if (c.id !== picked?.id) {
      if (!mayLeave()) return;
      setPicked(c);
    }
    focusItem();
  }

  /** After split or merge: show the result, on a page where it appears. */
  function show(c: Candidate) {
    setPicked(c);
    if (!c.pages.includes(pageNumber)) setPageNumber(c.pages[0]);
    focusItem();
  }

  async function post(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    }
    await load();
    setBusy(false);
  }

  const retry = () =>
    post(async () => {
      await api.post(`/api/imports/${run.id}/retry`);
      toast({ message: "विफल पन्ने दोबारा कतार में हैं" });
    });

  async function merge() {
    setBusy(true);
    try {
      const res = await api.post<{ data: Candidate }>("/api/candidates/merge", {
        candidates: tray.map((t) => ({ id: t.id, expectedVersion: t.version })),
      });
      setTray([]);
      toast({ message: "हिस्से जोड़ दिए" });
      await load();
      show(res.data);
    } catch (err) {
      if (err instanceof ApiError && (err.code === "CONFLICT" || err.code === "ILLEGAL_TRANSITION")) {
        setTray([]);
        toast({ message: "चुने हिस्से इस बीच बदल गए। देखकर दोबारा चुनें।" });
      } else toast({ message: errorMessage(err, "हिस्से नहीं जुड़े।") });
      await load();
    }
    setBusy(false);
  }

  const makeDrafts = () =>
    post(async () => {
      setProblems([]);
      setMissing([]);
      try {
        const res = await api.post<{ data: { drafts: Drafted[] } }>(`/api/imports/${run.id}/drafts`, {
          candidateIds: chosenStories.slice(0, 100).map((c) => c.id),
        });
        const created = res.data.drafts.filter((d) => d.created).length;
        toast({ message: `${created} नए मसौदे, ${res.data.drafts.length - created} पहले से बने हैं।` });
        setMissing(res.data.drafts.filter((d) => d.missingImages > 0));
      } catch (err) {
        if (!(err instanceof ApiError) || !Array.isArray(err.details)) throw err;
        setProblems(err.details as Problem[]);
        toast({ message: "कोई ड्राफ़्ट नहीं बना।" });
      }
    });

  return (
    <>
      <PageHeader title="प्रूफ़ डेस्क" text={`जाँच बाकी ${run.counts.needsReview} · सत्यापित ${run.counts.verified} · कुल ${run.counts.total}`}>
        <StatusChip status={chip}>{stateText}</StatusChip>
        <Link href={`/admin/editions/${run.editionId}`} className={buttonClass("secondary")}>
          अंक पर लौटें
        </Link>
      </PageHeader>

      <div className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        {isActive(run.state) && <Notice tone="info">पन्ने पढ़े जा रहे हैं। यह पेज अपने आप ताज़ा होता रहेगा।</Notice>}
        {run.state === "CANCELLED" && <Notice tone="warning">पेज पढ़ने का काम रद्द हो गया।</Notice>}
        {(failed.length > 0 || run.state === "PARTIAL" || run.state === "FAILED") && (
          <Notice tone="error">
            <p className="font-bold">{failed.length ? `पेज ${failed.join(", ")} पढ़े नहीं जा सके।` : "सभी पेज पढ़े नहीं जा सके।"}</p>
            {can("extraction.run") && (run.state === "PARTIAL" || run.state === "FAILED") && (
              <Button variant="secondary" disabled={busy} onClick={retry}>
                विफल पन्ने दोबारा पढ़ें
              </Button>
            )}
          </Notice>
        )}

        <nav aria-label="पन्ने" className="flex flex-wrap gap-2">
          {run.pages.map((p) => (
            <FilterChip key={p.pageNumber} selected={p.pageNumber === pageNumber} onClick={() => goTo(p.pageNumber)}>
              पृष्ठ {p.pageNumber}
              <span className="text-meta">{p.state === "DONE" ? `${p.counts.needsReview} बाकी` : pageStates[p.state]}</span>
            </FilterChip>
          ))}
        </nav>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section aria-label={`पृष्ठ ${pageNumber} की तस्वीर`} className="lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:overflow-y-auto">
            {!shown ? (
              <LoadingState />
            ) : (
              <>
                {shown.state === "FAILED" && (
                  <Notice tone="error">
                    <p>यह पन्ना पढ़ा नहीं जा सका, इसलिए इसके हिस्से नहीं हैं।</p>
                    {shown.error && <p className="text-meta">{shown.error}</p>}
                  </Notice>
                )}
                <div className="relative border border-border-dark bg-cream-dark">
                  {/* eslint-disable-next-line @next/next/no-img-element -- access-checked by the API per request */}
                  <img
                    src={getImageUrl(shown.image.preview)}
                    alt={`पृष्ठ ${pageNumber}`}
                    width={shown.widthPt ?? undefined}
                    height={shown.heightPt ?? undefined}
                    className="block h-auto w-full"
                  />
                  {items.flatMap((c, i) =>
                    c.blocks
                      .filter((b) => b.pageNumber === pageNumber)
                      .map((b, j) => {
                        const [x0, y0, x1, y1] = b.bbox;
                        const on = c.id === picked?.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            data-region={b.id}
                            aria-pressed={on}
                            aria-label={`${i + 1}. ${itemName(c)} (${kinds[c.kind]}, ${itemStates[c.state][1]})`}
                            // One tab stop per item; the list beside it is the large target.
                            tabIndex={j === 0 ? 0 : -1}
                            onClick={() => select(c)}
                            style={{ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` }}
                            className={`absolute border-charcoal ${borders[c.kind]} ${c.kind === "NOTICE" ? "border-4" : "border-2"} ${on ? "z-10 bg-newspaper-red/15 outline-3 outline-newspaper-red" : ""}`}
                          >
                            <span
                              aria-hidden
                              className={`absolute top-0 left-0 whitespace-nowrap px-1 text-[0.7rem] leading-4 text-white ${on ? "bg-newspaper-red" : "bg-charcoal"}`}
                            >
                              {i + 1}
                              {j === 0 && ` ${kinds[c.kind]}${c.state === "EXCLUDED" ? " · हटाया" : ""}`}
                            </span>
                          </button>
                        );
                      }),
                  )}
                </div>
                <a href={getImageUrl(shown.image.preview)} target="_blank" rel="noreferrer" className={`${buttonClass("link")} mt-1`}>
                  तस्वीर बड़ी खोलें
                </a>
              </>
            )}
          </section>

          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="items">
              <h2 id="items" className="mb-2 font-heading text-section">
                पृष्ठ {pageNumber} के हिस्से
              </h2>
              {shown && !items.length && <EmptyState title="इस पन्ने पर कोई हिस्सा नहीं" />}
              <ol className="flex flex-col gap-2">
                {items.map((c, i) => (
                  <li key={c.id} className="flex flex-col border border-border-dark bg-paper">
                    <button
                      type="button"
                      aria-current={c.id === picked?.id ? "true" : undefined}
                      onClick={() => select(c)}
                      className={`flex min-h-11 flex-wrap items-center gap-2 px-3 py-2 text-left ${c.id === picked?.id ? "border-l-4 border-newspaper-red bg-cream-dark font-bold" : ""}`}
                    >
                      <span>
                        {i + 1}. {itemName(c)}
                      </span>
                      <span className="text-meta">
                        {kinds[c.kind]} · {itemStates[c.state][1]}
                        {!!c.flags?.length && ` · ${c.flags.length} चेतावनी`}
                        {unsure(c.confidence) && " · कम भरोसा"}
                      </span>
                    </button>
                    {canWork && (c.state === "NEEDS_REVIEW" || c.state === "VERIFIED") && (
                      <div className="border-t border-border-dark px-3">
                        <Checkbox
                          label={`हिस्सा ${i + 1} जोड़ने के लिए चुनें`}
                          checked={tray.some((t) => t.id === c.id)}
                          onCheckedChange={(v) =>
                            setTray((t) => (v === true ? [...t, { id: c.id, version: c.version, name: itemName(c) }] : t.filter((x) => x.id !== c.id)))
                          }
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {tray.length > 0 && (
                <div className="mt-3 flex flex-col gap-2 border-2 border-charcoal p-3">
                  <p className="font-bold">इसी क्रम में जुड़ेंगे (दूसरे पन्नों से भी चुन सकते हैं):</p>
                  <ol className="list-decimal pl-5">
                    {tray.map((t) => (
                      <li key={t.id}>{t.name}</li>
                    ))}
                  </ol>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={tray.length < 2 || dirty || busy} onClick={merge}>
                      {tray.length} हिस्से जोड़ें
                    </Button>
                    <Button variant="secondary" onClick={() => setTray([])}>
                      चुनाव हटाएँ
                    </Button>
                  </div>
                  {dirty && <p className="text-meta">जोड़ने से पहले अपने बदलाव सहेजें।</p>}
                </div>
              )}
            </section>

            {picked && (
              <section aria-labelledby="item" className="border-t-2 border-charcoal pt-3">
                <h2 id="item" ref={heading} tabIndex={-1} className="mb-2 font-heading text-section">
                  चुना हुआ हिस्सा
                </h2>
                <DeskItem
                  key={picked.id}
                  candidate={picked}
                  latest={shown ? latest : picked}
                  canWork={canWork}
                  pageNumber={pageNumber}
                  onPage={goTo}
                  onDirty={setDirty}
                  reload={load}
                  onSaved={(c) => {
                    setPicked(c);
                    setTray((t) => t.map((x) => (x.id === c.id ? { id: c.id, version: c.version, name: itemName(c) } : x)));
                  }}
                  onSplit={([rest, part]) => {
                    setTray([]);
                    show(part.pages.includes(pageNumber) ? part : rest);
                  }}
                />
                {canWork && canLink && picked.kind === "STORY" && picked.state === "VERIFIED" && (
                  <details>
                    <summary className="min-h-11 cursor-pointer focus-visible:outline">और विकल्प</summary>
                    <Button variant="secondary" disabled={busy || dirty} onClick={() => setAsk({
                      title: "मौजूदा खबर से जोड़ें",
                      text: "इस अंक के पेज उस खबर से जुड़ेंगे।",
                      confirm: "पेज जोड़ें",
                      field: { label: "खबर की आईडी", type: "number" },
                      run: (value) => post(async () => {
                        const { data } = await api.post<{ data: Candidate }>(`/api/candidates/${picked.id}/link`, {
                          articleId: Number(value), expectedVersion: picked.version,
                        });
                        show(data);
                        toast({ message: "पेज खबर से जुड़ गए।" });
                      }),
                    })}>मौजूदा खबर से जोड़ें</Button>
                  </details>
                )}
              </section>
            )}
          </div>
        </div>

        <ActionDialog ask={ask} onClose={() => setAsk(null)} />
        <section aria-labelledby="drafts" className="flex flex-col gap-3 border-t-2 border-charcoal pt-3">
          <h2 id="drafts" className="font-heading text-section">
            खबरों के ड्राफ़्ट
          </h2>
          <p>ड्राफ़्ट प्रकाशित नहीं होते। हर खबर को संपादक में पूरा करके मंज़ूरी के लिए भेजना होगा।</p>
          {!stories.length && <p className="text-muted">अभी कोई सत्यापित खबर ड्राफ़्ट बनने के लिए बाकी नहीं है।</p>}
          {stories.length > 0 && !can("draft.prepare") && <p>{run.deniedActions?.["draft.prepare"]}</p>}
          {can("draft.prepare") && ["REVIEW_READY", "PARTIAL", "COMPLETED"].includes(run.state) && stories.length > 0 && (
            <>
              <ul>
                {stories.map((c) => (
                  <li key={c.id}>
                    <Checkbox
                      label={itemName(c)}
                      checked={!skipped.includes(c.id)}
                      onCheckedChange={(v) => setSkipped((s) => (v === true ? s.filter((x) => x !== c.id) : [...s, c.id]))}
                    />
                  </li>
                ))}
              </ul>
              <Button className="self-start" busy={busy} disabled={!chosenStories.length || dirty} onClick={makeDrafts}>
                {chosenStories.length} खबरों के ड्राफ़्ट बनाएँ
              </Button>
            </>
          )}
          {missing.length > 0 && (
            <Notice tone="warning">
              <p className="font-bold">{missingPhotos(missing)}</p>
              <ul className="list-disc pl-5">
                {missing.map((d) => (
                  <li key={d.candidateId}>
                    {d.articleId ? <Link href={`/admin/articles/${d.articleId}`} className="underline">
                      {nameOf(d.candidateId)}
                    </Link> : nameOf(d.candidateId)}
                    : {d.missingImages}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {problems.length > 0 && (
            <Notice tone="error">
              <p className="font-bold">कोई ड्राफ़्ट नहीं बना। पहले ये ठीक करें:</p>
              <ul className="list-disc pl-5">
                {problems.map((p) => (
                  <li key={p.candidateId}>
                    {nameOf(p.candidateId)}: {p.messageHi || p.message}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {drafted.length > 0 && (
            <ul className="flex flex-col gap-2">
              {drafted.map((c) => (
                <li key={c.id}>
                  {c.state === "LINKED" && <p>मसौदा पहले से बना है।</p>}
                  {c.articleId ? <Link href={`/admin/articles/${c.articleId}`} className={buttonClass("link")}>
                    {itemName(c)} का मसौदा खोलें
                  </Link> : <p>{itemName(c)} · मसौदा खोलने की अनुमति नहीं है।</p>}
                </li>
              ))}
            </ul>
          )}
          {shown && canWork && ["PARTIAL", "BLOCKED", "REVIEW_READY"].includes(run.state) && (
            <details>
              <summary className="min-h-11 cursor-pointer focus-visible:outline">और विकल्प</summary>
              <Button variant="secondary" disabled={busy || dirty} onClick={() => setAsk({
                title: `PDF पेज ${pageNumber} से खबर जोड़ें`,
                text: "छपा शीर्षक और पाठ भरें।",
                confirm: "खबर जोड़ें",
                field: { label: "छपा शीर्षक", type: "text" },
                note: { label: "छपा पाठ" },
                run: (title, text) => post(async () => {
                  const { data } = await api.post<{ data: Candidate }>(`/api/imports/${run.id}/stories`, { pageNumber, title, text });
                  show(data);
                  toast({ message: "खबर जाँच के लिए जोड़ी गई।" });
                }),
              })}>इस पेज से खबर जोड़ें</Button>
            </details>
          )}
        </section>
      </div>
    </>
  );
}
