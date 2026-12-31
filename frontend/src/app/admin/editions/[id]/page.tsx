"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import Assignments from "@/components/admin/assignments";
import ExtractionRuns from "@/components/admin/extraction-runs";
import PageText from "@/components/admin/page-text";
import FileUpload from "@/components/admin/file-upload";
import { ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Checkbox, Field, Input } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, errorStatus } from "@/lib/api";
import { issueRange } from "@/lib/issues";
import { allows } from "@/lib/workflow";
import type { AdminEdition, Id } from "@/types/api";

const publication = { UNRELEASED: ["draft", "अप्रकाशित"], LIVE: ["published", "वेबसाइट पर है"], WITHDRAWN: ["withdrawn", "हटाया गया"] } as const;

export default function AdminEditionPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const [edition, setEdition] = useState<AdminEdition | null>(null);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  /** The file the clearance box was ticked for; a new file needs a new tick. */
  const [cleared, setCleared] = useState<Id | null>(null);
  const [busy, setBusy] = useState(false);
  const [textPage, setTextPage] = useState<{ fileId: Id; page: number } | null>(null);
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
  const ready = target?.state === "READY" ? target : undefined;
  const assets = `/api/edition-files/${fileId}`;
  const can = (a: string) => allows(edition.allowedActions, a);
  const blockers = edition.blockers ?? [];
  const approved = !!edition.approval && edition.approval.valid !== false && edition.approval.fileId === fileId;
  /** There is something readers have not been given yet. */
  const pending = !live || isNew;
  const [chip, chipText] = publication[edition.publication];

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
        {can("file.manage") && (
          <>
            {live && <h2 className="font-heading text-section">Replace with a New PDF</h2>}
            <FileUpload key={upload?.id ?? "new"} editionId={edition.id} current={upload} exportForId={waiting?.id} onDone={load} />
          </>
        )}
        {isNew && (
          <Notice tone="warning">
            <p className="font-bold">नई फ़ाइल, अभी प्रकाशित नहीं</p>
            <p>पढ़ने वालों को अभी पुरानी फ़ाइल दिख रही है। नीचे के पन्ने नई फ़ाइल के हैं।</p>
          </Notice>
        )}

        {ready && <ExtractionRuns key={ready.id} fileId={ready.id} actions={edition.allowedActions} reasons={edition.deniedActions} />}

        {!!edition.pages?.length && (
          <section aria-labelledby="pages">
            <h2 id="pages" className="mb-2 font-heading text-section">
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
                    {isCover ? (
                      <span className="text-meta font-bold text-newspaper-red">मुखपृष्ठ</span>
                    ) : (
                      can("file.manage") &&
                      pending && (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          aria-label={`पृष्ठ ${p.pageNumber} को मुखपृष्ठ बनाएँ`}
                          onClick={() => run(() => api.post(`/api/editions/${edition.id}/cover`, { pageNumber: p.pageNumber, expectedVersion: edition.version }), "मुखपृष्ठ बदल दिया")}
                        >
                          मुखपृष्ठ बनाएँ
                        </Button>
                      )
                    )}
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
            <a href={`${assets}/pdf`} target="_blank" rel="noreferrer" className={`${buttonClass("secondary")} mt-3`}>
              यही पूरी PDF खोलें
            </a>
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
            <Checkbox
              label="मैंने पूरी फ़ाइल के सभी पन्ने देख लिए हैं। इसमें छपा हर समाचार, तस्वीर और विज्ञापन सबको दिखाया जा सकता है।"
              checked={cleared === fileId}
              onCheckedChange={(v) => setCleared(v === true ? (fileId ?? null) : null)}
            />
            <Button
              className="self-start"
              busy={busy}
              disabled={cleared !== fileId || blockers.length > 0}
              onClick={() =>
                run(
                  () => api.post(`/api/editions/${edition.id}/approve`, { fileId: ready.id, sha256: ready.sha256, clearedWholeFile: true, expectedVersion: edition.version }),
                  "अंक मंज़ूर हुआ",
                )
              }
            >
              अंक मंज़ूर करें
            </Button>
          </section>
        )}

        <div className="flex flex-wrap gap-3">
          {pending && approved && can("publication.publish") && (!live || can("publication.correct")) && (
            <Button
              busy={busy}
              onClick={() =>
                setAsk({
                  title: "अंक प्रकाशित करें?",
                  text: "पूरा अंक और उसकी PDF सबको दिखने लगेंगे।",
                  confirm: "प्रकाशित करें",
                  run: () => void run(() => api.post(`/api/editions/${edition.id}/release`, { expectedVersion: edition.version }), "अंक प्रकाशित हुआ"),
                })
              }
            >
              अंक प्रकाशित करें
            </Button>
          )}
          {live && can("publication.withdraw") && (
            <Button
              variant="danger"
              busy={busy}
              onClick={() =>
                setAsk({
                  title: "अंक वेबसाइट से हटाएँ?",
                  text: "PDF, पन्ने और खोज के नतीजे तुरंत बंद हो जाएँगे।",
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
