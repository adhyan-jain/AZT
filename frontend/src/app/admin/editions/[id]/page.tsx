"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import IssueStorySelection, { type SelectedStory } from "@/components/admin/issue-story-selection";
import Assignments from "@/components/admin/assignments";
import ExtractionRuns from "@/components/admin/extraction-runs";
import PageText from "@/components/admin/page-text";
import FileUpload from "@/components/admin/file-upload";
import { ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Checkbox, Field, Input, Select } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { issueRange } from "@/lib/issues";
import { allows } from "@/lib/workflow";
import type { AdminEdition, EditionFile, Id } from "@/types/api";

const publication = { UNRELEASED: ["draft", "अप्रकाशित"], LIVE: ["published", "वेबसाइट पर है"], WITHDRAWN: ["withdrawn", "हटाया गया"] } as const;

export default function AdminEditionPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const [edition, setEdition] = useState<AdminEdition | null>(null);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  /** The file the clearance box was ticked for; a new file needs a new tick. */
  const [selectedStories, setSelectedStories] = useState<SelectedStory[]>([]);
  const [cleared, setCleared] = useState<Id | null>(null);
  const [busy, setBusy] = useState(false);
  const [textPage, setTextPage] = useState<{ fileId: Id; page: number } | null>(null);
  const [preparing, setPreparing] = useState<EditionFile | null>(null);
  const [cover, setCover] = useState<string>();
  const [preview, setPreview] = useState<{ url: string; expiresAt: string; file: Id }>();
  const [previewBusy, setPreviewBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);

  const load = useCallback(
    () =>
      api.get<{ data: AdminEdition }>(`/api/admin/editions/${id}`).then(
        (res) => {
          setEdition(res.data);
          setError("");
        },
        (err) => {
          setEdition(null);
          setForbidden([403, 404].includes(errorStatus(err) ?? 0));
          setError(errorMessage(err, "अंक लोड नहीं हो सका।"));
        },
      ),
    [id],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const preparingId = preparing?.state === "CHECKING" ? preparing.id : edition?.files?.find((file) => file.state === "CHECKING")?.id;
  useEffect(() => {
    if (preparingId == null) return;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [preparingId, load]);

  if (!edition && forbidden) return <NoAccess />;
  if (!edition) return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState />;

  const live = edition.publication === "LIVE";
  const { fileId, liveFileId } = edition;
  const isNew = liveFileId != null && fileId !== liveFileId;
  // The newest upload that still counts; on a live issue, only ones made after the public file.
  const recent = [...(edition.files ?? [])]
    .reverse()
    .filter((f) => f.state !== "CANCELLED" && f.state !== "REPLACED" && (liveFileId == null || Number(f.id) > Number(liveFileId)));
  const waiting = recent.find((f) => f.kind === "QUARK" && f.state === "NEEDS_EXPORT");
  const upload = waiting ? recent.find((f) => f.exportForId === waiting.id) ?? waiting :
    recent.find((f) => f.state !== "ARCHIVED");
  const target = edition.files?.find((f) => f.id === fileId);
  const preparingFile = edition.files?.find((file) => file.id === preparing?.id);
  const checking = target?.state === "CHECKING" ? target : !preparingFile && preparing?.state === "CHECKING" ? preparing : undefined;
  const ready = target?.state === "READY" ? target : undefined;
  const assets = `/api/edition-files/${fileId}`;
  const can = (a: string) => allows(edition.allowedActions, a);
  const blockers = edition.blockers ?? [];
  const impact = edition.takedown;
  const approved = !!edition.approval && edition.approval.valid !== false && edition.approval.fileId === fileId;
  /** There is something readers have not been given yet. */
  const pending = !live || isNew || (liveFileId != null && (edition.liveCoverPage ?? 1) !== edition.coverPage);
  const [chip, chipText] = publication[edition.publication];
  const uploadForm = <FileUpload editionId={edition.id} current={upload} exportForId={waiting?.id} onDone={load} onChecking={setPreparing} />;
  const publishing = approved || (live && !isNew);
  const abovePages = target?.id === fileId && edition.pages?.some((p) => p.state === "READY");
  const coverOptions = (edition.pages ?? []).filter((p) => p.state === "READY")
    .map((p) => ({ value: String(p.pageNumber), label: "पेज " + p.pageNumber }));

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast({ message: done });
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    }
    await load();
    setBusy(false);
  }

  return (
    <>
      <PageHeader title={edition.title} text={issueRange(edition)}>
        <StatusChip status={chip}>{chipText}</StatusChip>
        {live && (
          <Link href={`/digital-paper/${edition.slug}`} className={buttonClass("secondary")}>
            वेबसाइट पर देखें
          </Link>
        )}
      </PageHeader>

      <div className="flex max-w-4xl flex-col gap-6">
        {error && <Notice tone="error">{error}</Notice>}
        {checking ? <p role="status" className="font-bold">
          पन्ने{checking.pageCount ? " · " + checking.pageCount + " में से " + (checking.pagesRead ?? 0) + " पन्ने पढ़े गए।" : " · पेज तैयार हो रहे हैं।"}
          {abovePages && <a href="#pages" className={buttonClass("link")}>पेज देखें</a>}
        </p> : ready && !publishing ? <ExtractionRuns key={ready.id} fileId={ready.id} actions={edition.allowedActions} reasons={edition.deniedActions} onSettled={load} /> :
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold">{publishing ? "प्रकाशन" : "अपलोड"}</p>
            {pending && publishing && can("publication.publish") && <a href="#issue-publication" className={buttonClass("link")}>प्रकाशन पर जाएँ</a>}
          </div>}
        {can("file.manage") && <details open={!ready || !!checking}>
          <summary className="min-h-11 cursor-pointer focus-visible:outline">{ready && !checking ? "नई फ़ाइल और दूसरे विकल्प" : "फ़ाइल अपलोड"}</summary>
          {uploadForm}
          {ready && publishing && <ExtractionRuns key={ready.id} fileId={ready.id} actions={edition.allowedActions} reasons={edition.deniedActions} />}
        </details>}
        {isNew && (
          <Notice tone="warning">
            <p className="font-bold">नई फ़ाइल, अभी प्रकाशित नहीं</p>
            <p>पढ़ने वालों को अभी पुरानी फ़ाइल दिख रही है। नीचे के पन्ने नई फ़ाइल के हैं।</p>
          </Notice>
        )}

        {!!edition.pages?.length && (
          <section id="pages" aria-labelledby="pages-title">
            <h2 id="pages-title" className="mb-2 font-heading text-section">
              Pages and Cover
            </h2>
            {ready && can("file.manage") && (
              <details className="mb-3 border border-border p-3">
                <summary className="min-h-11 cursor-pointer focus-visible:outline">छपे पृष्ठ क्रमांक बदलें</summary>
                <form key={`${ready.id}:${edition.version}`} className="flex flex-col gap-3" onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  const pages = edition.pages!.map((p) => ({
                    pageNumber: p.pageNumber, printLabel: String(values.get(`page-${p.pageNumber}`) ?? "").trim() || null,
                  }));
                  void run(() => api.patch(`/api/edition-files/${ready.id}/page-labels`, { expectedVersion: edition.version, pages }), "पृष्ठ क्रमांक सहेजे गए।");
                }}>
                  <div className="grid gap-2 sm:grid-cols-4">
                    {edition.pages.map((p) => (
                      <Field key={p.pageNumber} label={`PDF पृष्ठ ${p.pageNumber}`}>
                        {(props) => <Input {...props} name={`page-${p.pageNumber}`} defaultValue={p.printLabel ?? ""} maxLength={32} />}
                      </Field>
                    ))}
                  </div>
                  <Button type="submit" busy={busy} className="self-start">क्रमांक सहेजें</Button>
                </form>
              </details>
            )}
            {ready && can("file.manage") && pending && coverOptions.length > 0 && <form className="mb-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              void run(() => api.post("/api/editions/" + edition.id + "/cover", { pageNumber: Number(cover), expectedVersion: edition.version }), "मुखपृष्ठ बदल दिया।");
            }}>
              <Field label="मुखपृष्ठ">{(props) => <Select {...props} value={cover ?? String(edition.coverPage ?? 1)} onValueChange={setCover} options={coverOptions} />}</Field>
              <Button type="submit" variant="secondary" disabled={cover == null || Number(cover) === (edition.coverPage ?? 1)} busy={busy}>मुखपृष्ठ बदलें</Button>
            </form>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {edition.pages.map((p) => {
                const isCover = p.pageNumber === (edition.coverPage ?? 1);
                return (
                  <li key={p.pageNumber} className="flex flex-col gap-1">
                    {p.state === "FAILED" ? (
                      <span className="aspect-[212/288] w-full border border-border-dark bg-cream-dark" />
                    ) : (
                      <a href={`${assets}/pages/${p.pageNumber}/preview`} target="_blank" rel="noreferrer" aria-label={`पृष्ठ ${p.pageNumber} बड़ा देखें`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- access-checked by the API per request */}
                        <img
                          src={`${assets}/pages/${p.pageNumber}/thumb`}
                          alt=""
                          loading="lazy"
                          width={200}
                          height={272}
                          className={`aspect-[212/288] w-full bg-cream-dark object-contain ${isCover ? "border-3 border-newspaper-red" : "border border-border-dark"}`}
                        />
                      </a>
                    )}
                    <span className="text-meta">
                      पृष्ठ {p.pageNumber}
                      {p.state === "FAILED" && " (नहीं बना)"}
                    </span>
                    {isCover && <span className="text-meta font-bold text-newspaper-red">मुखपृष्ठ</span>}
                    {ready && p.state === "READY" && can("approval.grant") && <Button variant="text" onClick={() => setTextPage({ fileId: ready.id, page: p.pageNumber })}>
                      पाठ जाँचें
                    </Button>}
                  </li>
                );
              })}
            </ul>
            {isNew && liveFileId != null && can("approval.grant") && <form className="my-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              const page = Number(new FormData(event.currentTarget).get("publicPage"));
              if (page > 0) setTextPage({ fileId: liveFileId, page });
            }}>
              <Field label="वेबसाइट पर खुले अंक का पन्ना">{(p) => <Input {...p} name="publicPage" type="number" inputMode="numeric" required min={1} />}</Field>
              <Button type="submit" variant="secondary">पाठ जाँचें</Button>
            </form>}
            {textPage && can("approval.grant") && <PageText key={`${textPage.fileId}-${textPage.page}`} page={textPage.page}
              path={`/api/admin/issue-text/${edition.id}/${textPage.fileId}/${textPage.page}`} close={() => setTextPage(null)} onSave={load} />}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button variant="secondary" busy={previewBusy} onClick={async () => {
                if (!fileId) return;
                setPreviewBusy(true);
                setPreview(undefined);
                try {
                  const { data } = await api.post<{ data: { url: string; expiresAt: string } }>(`${assets}/preview-link`, { kind: "pdf" });
                  setPreview({ ...data, file: fileId });
                } catch (failure) {
                  toast({ message: errorMessage(failure, "लिंक नहीं बना। दोबारा कोशिश करें।") });
                } finally {
                  setPreviewBusy(false);
                }
              }}>{preview?.file === fileId ? "नया लिंक बनाएँ" : "PDF देखने का लिंक बनाएँ"}</Button>
              {preview && preview.file === fileId && <>
                <a href={preview.url} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>पूरी PDF खोलें</a>
                <span role="status">लिंक पाँच मिनट तक खुलेगा।</span>
              </>}
            </div>
          </section>
        )}

        <Assignments id={edition.id} kind="editions" assignments={edition.assignments ?? []} edit={can("edition.assign")}
          write={async (path, data, method = "post") => {
            await api[method](path, { ...data, expectedVersion: edition.version });
            toast({ message: "सौंपा हुआ काम बदल गया।" });
            await load();
          }} />
        {blockers.length > 0 && (
          <Notice tone="warning">
            <p className="font-bold">प्रकाशन से पहले ठीक करें:</p>
            <ul className="list-disc pl-5">
              {blockers.map((b) => (
                <li key={b.code}>{b.messageHi || b.message}</li>
              ))}
            </ul>
          </Notice>
        )}

        {ready && pending && can("approval.grant") && !approved && (
          <section aria-label="मंज़ूरी" className="flex flex-col gap-3 border-t-2 border-charcoal pt-3">
            <IssueStorySelection key={fileId} issueId={edition.id} selected={selectedStories} onChange={setSelectedStories} />
            <Checkbox
              label="मैंने पूरी फ़ाइल के सभी पन्ने देख लिए हैं। इसमें छपा हर समाचार, तस्वीर और विज्ञापन सबको दिखाया जा सकता है।"
              checked={cleared === fileId}
              onCheckedChange={(v) => setCleared(v === true ? (fileId ?? null) : null)}
            />
            <Button
              className="self-start"
              busy={busy}
              disabled={cleared !== fileId || blockers.length > 0}
              onClick={() => setAsk({
                title: "अंक मंज़ूर करें?",
                text: selectedStories.length ? `PDF के साथ ये खबरें मंज़ूरी में जुड़ेंगी। ${selectedStories.map(({ title }) => title).join(" • ")}` : "इस मंज़ूरी में पूरी PDF शामिल है।",
                confirm: "मंज़ूर करें",
                run: () => void run(() => api.post(`/api/editions/${edition.id}/approve`, {
                  fileId: ready.id, sha256: ready.sha256, clearedWholeFile: true, expectedVersion: edition.version,
                  stories: selectedStories.map(({ id, revisionId, expectedVersion }) => ({ id, revisionId, expectedVersion })),
                }), "अंक मंज़ूर हुआ"),
              })}
            >
              अंक मंज़ूर करें
            </Button>
          </section>
        )}

        {pending && approved && edition.approval?.stories === null && <Notice tone="warning">
          साथ चुनी गई सभी खबरें देखने की अनुमति चाहिए।
        </Notice>}
        <div id="issue-publication" className="flex flex-wrap gap-3">
          {pending && approved && edition.approval?.stories !== null && can("publication.publish") && (!live || can("publication.correct")) && (
            <Button
              busy={busy}
              onClick={() =>
                setAsk({
                  title: "अंक प्रकाशित करें?",
                  text: isNew && live && impact
                    ? `नई PDF लगेगी। पिछली PDF के ${impact.pages} पन्ने, ${impact.clips} कटे हिस्से और खोज के ${impact.searchPages} पन्ने हटेंगे।`
                    : edition.approval?.storyCount
                    ? `PDF और चुनी गई ${edition.approval.storyCount} खबरें एक साथ प्रकाशित होंगी।`
                    : "पूरा अंक और उसकी PDF सबको दिखने लगेंगे।",
                  confirm: "प्रकाशित करें",
                  run: () => void run(() => api.post(`/api/editions/${edition.id}/release`, { expectedVersion: edition.version, stories: edition.approval?.stories ?? [] }), "अंक प्रकाशित हुआ"),
                })
              }
            >
              अभी प्रकाशित करें
            </Button>
          )}
          {live && can("publication.withdraw") && impact && (
            <Button
              variant="danger"
              busy={busy}
              onClick={() =>
                setAsk({
                  title: "अंक वेबसाइट से हटाएँ?",
                  text: `PDF, ${impact.pages} पन्ने, ${impact.clips} कटे हिस्से और खोज के ${impact.searchPages} पन्ने तुरंत हटेंगे। पहले से डाउनलोड की गई प्रतियाँ लोगों के पास रहेंगी।${impact.legacyCopies ? " पुरानी PDF के सीधे लिंक की जाँच करें।" : ""}`,
                  confirm: "हटाएँ",
                  field: { label: "हटाने की वजह", type: "text" },
                  run: (reason) => void run(() => api.post(`/api/editions/${edition.id}/withdraw`, { reason, expectedVersion: edition.version }), "अंक हटा दिया गया"),
                })
              }
            >
              वेबसाइट से हटाएँ
            </Button>
          )}
        </div>
      </div>
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}
