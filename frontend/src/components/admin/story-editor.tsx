"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Assignments, { type AssignmentWrite } from "@/components/admin/assignments";
import StoryMaintenance from "@/components/admin/story-maintenance";
import SubjectPicker from "@/components/admin/subject-picker";
import StoryReview from "@/components/admin/story-review";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import PageLinks from "@/components/admin/page-links";
import { ErrorState, LoadingState, NoAccess, Notice, PageHeader } from "@/components/admin/page-parts";
import RichText from "@/components/admin/rich-text";
import TagPicker, { type TaxonomyOption } from "@/components/TagPicker";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusChip, type Status } from "@/components/ui/chip";
import { Field, Input, Textarea } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorMessage, errorStatus, getImageUrl, uploadFile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/issues";
import { articleHtml } from "@/lib/sanitize";
import { stateChip } from "@/lib/state-chip";
import { toHtml } from "@/lib/text";
import { clearStoryCopy, readStoryCopy, storyCopyStorage, writeStoryCopy } from "@/lib/unsent-story";
import { useUnsaved } from "@/lib/use-unsaved";
import { allows, storyActions, type StoryAction } from "@/lib/workflow";
import type { AdminArticle, Draft, Id, Revision } from "@/types/api";

const blank: Draft = { title: "", excerpt: "", content: "", author: "", featuredImage: "", imageAlt: "", imageCredit: "", imageCaption: "", regionIds: [], communityIds: [], categoryIds: [], tagIds: [], subjectIds: [] };

const toDraft = (r: Revision): Draft => {
  const d = Object.fromEntries(Object.keys(blank).map((k) => [k, r[k as keyof Draft] ?? blank[k as keyof Draft]])) as Draft;
  return { ...d, content: toHtml(d.content) };
};

type SaveState = "saved" | "dirty" | "saving" | "failed" | "conflict";

const saveText: Record<SaveState, string> = {
  saved: "Saved",
  dirty: "Unsaved changes",
  saving: "Saving…",
  failed: "सहेजा नहीं जा सका। दोबारा कोशिश होगी।",
  conflict: "Changes conflict",
};

export default function StoryEditor({ articleId }: { articleId?: string }) {
  const toast = useToast();
  const { access, user, expired } = useAuth();
  const userId = user?.id;
  const activeEditor = useRef(false);
  const [localCopy, setLocalCopy] = useState<ReturnType<typeof readStoryCopy>>(null);
  const [meta, setMeta] = useState<AdminArticle | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [save, setSave] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(!!articleId);
  const [theirs, setTheirs] = useState<AdminArticle | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  // Remounts the editor when the text is replaced by a server copy.
  const [generation, setGeneration] = useState(0);
  const [options, setOptions] = useState<Record<"regions" | "communities" | "categories" | "tags", TaxonomyOption[]>>({ regions: [], communities: [], categories: [], tags: [] });

  // Mutable save bookkeeping: the latest text, what has been sent, and the version it was based on.
  const s = useRef({ id: articleId as Id | undefined, version: 0, draft: blank, edits: 0, saved: 0, conflict: false, inflight: null as Promise<boolean> | null, timer: 0, creation: null as { key: string; draft: Draft; edits: number } | null });

  const fetchMeta = useCallback(async () => (await api.get<{ data: AdminArticle }>(`/api/admin/articles/${s.current.id}`, { stay: true })).data, []);

  useEffect(() => {
    activeEditor.current = true;
    return () => { activeEditor.current = false; };
  }, []);

  const load = useCallback(async () => {
    if (!s.current.id) return;
    try {
      const data = await fetchMeta();
      const next = toDraft(data.working);
      Object.assign(s.current, { version: data.version, draft: next, saved: s.current.edits, conflict: false });
      setMeta(data);
      setDraft(next);
      setGeneration((g) => g + 1);
      setSave("saved");
      setLoadError("");
      setForbidden(false);
    } catch (err) {
      setForbidden([403, 404].includes(errorStatus(err) ?? 0));
      setLoadError(errorMessage(err, "खबर लोड नहीं हो सकी।"));
    }
    setLoading(false);
  }, [fetchMeta]);

  useEffect(() => {
    void Promise.resolve().then(load);
    for (const kind of ["regions", "communities", "categories"] as const) {
      api.get<{ data: TaxonomyOption[] }>(`/api/${kind}`).then(
        (r) => setOptions((o) => ({ ...o, [kind]: r.data })),
        () => {},
      );
    }
    api.get<{ data: TaxonomyOption[] }>("/api/admin/story-tags", { stay: true }).then(
      (r) => setOptions((o) => ({ ...o, tags: r.data })),
      () => {},
    );
    const state = s.current;
    return () => clearTimeout(state.timer);
  }, [load]);

  /** Resolves true once everything typed so far is on the server. */
  const flush = useCallback(
    async function flush(): Promise<boolean> {
      const c = s.current;
      clearTimeout(c.timer);
      if (c.inflight) await c.inflight;
      if (c.conflict || expired) return false;
      if (c.saved === c.edits) return true;
      // A story needs a headline before it can exist.
      if (!c.id && !c.draft.title.trim()) return false;
      let sending = c.edits;
      const storyKey = String(c.id ?? "new");
      setSave("saving");
      c.inflight = (async () => {
        try {
          if (!c.id) {
            c.creation ??= { key: crypto.randomUUID(), draft: c.draft, edits: sending };
            const { key, draft, edits } = c.creation;
            sending = edits;
            const { data } = await api.post<{ data: { id: Id; version: number } }>("/api/articles", draft, { stay: true, idempotencyKey: key });
            if (!activeEditor.current) return false;
            c.creation = null;
            c.id = data.id;
            c.version = data.version;
            window.history.replaceState(window.history.state, "", `/admin/articles/${data.id}`);
          } else {
            const res = await api.put<{ data?: { version?: number } }>(`/api/articles/${c.id}/draft`, { ...c.draft, expectedVersion: c.version }, { stay: true });
            c.version = res.data?.version ?? (await fetchMeta()).version;
          }
          if (!activeEditor.current) return false;
          c.saved = sending;
          if (userId !== undefined) {
            const store = storyCopyStorage();
            clearStoryCopy(store, userId, storyKey);
            if (c.edits !== sending) writeStoryCopy(store, userId, String(c.id ?? "new"), c.draft, c.version);
          }
          setSaveError("");
          setSave(c.edits === sending ? "saved" : "dirty");
          // State, blockers and buttons may have changed with the save.
          fetchMeta().then(setMeta, () => {});
          return true;
        } catch (err) {
          if (!activeEditor.current) return false;
          if (err instanceof ApiError && err.code === "CONFLICT" && c.id) {
            c.conflict = true;
            setSave("conflict");
          } else {
            setSave("failed");
            setSaveError(errorMessage(err, "इंटरनेट जाँचें।"));
            if (navigator.onLine && ![401, 403, 404].includes(errorStatus(err) ?? 0)) {
              c.timer = window.setTimeout(() => void flush(), 10_000);
            }
          }
          return false;
        }
      })();
      const ok = await c.inflight;
      c.inflight = null;
      return ok && c.saved === c.edits ? true : ok ? flush() : false;
    },
    [expired, fetchMeta, userId],
  );

  const change = useCallback(
    (patch: Partial<Draft>) => {
      const c = s.current;
      c.draft = { ...c.draft, ...patch };
      c.edits += 1;
      setDraft(c.draft);
      if (userId !== undefined) writeStoryCopy(storyCopyStorage(), userId, String(c.id ?? "new"), c.draft, c.version);
      if (c.conflict) return;
      setSave("dirty");
      clearTimeout(c.timer);
      c.timer = window.setTimeout(() => void flush(), 1500);
    },
    [flush, userId],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active && userId !== undefined) setLocalCopy(readStoryCopy(storyCopyStorage(), userId, articleId ?? "new"));
    });
    return () => { active = false; };
  }, [userId, articleId]);

  useEffect(() => {
    const retry = () => { if (s.current.edits !== s.current.saved) void flush(); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [flush]);

  useUnsaved(save !== "saved");

  if (forbidden) return <NoAccess />;
  if (loading) return <LoadingState />;
  if (loadError && !meta) return <ErrorState message={loadError} onRetry={load} />;

  const working = meta?.working;
  const live = meta?.publication === "LIVE";
  const blockers = meta?.blockers ?? [];
  const can = (permission: string) => allows(meta?.allowedActions, permission);
  const editable = !meta || (!meta.deletedAt && can("draft.edit"));
  const canUpload = user?.role === "ADMIN" || access.permissions.includes("media.upload");
  const actions = meta && !meta.deletedAt && working
    ? storyActions(working.state, meta.publication, meta.allowedActions)
      .filter((action) => action !== "schedule" || !live || can("publication.correct"))
    : [];

  async function act(path: string, body: (fresh: AdminArticle) => unknown, done: string) {
    setBusy(true);
    try {
      if (await flush()) {
        const fresh = await fetchMeta();
        // Never approve or publish a copy this screen has not shown.
        if (fresh.version !== s.current.version) {
          s.current.conflict = true;
          setSave("conflict");
        } else {
          await api.post(`/api/articles/${fresh.id}/${path}`, { ...(body(fresh) as object), expectedVersion: fresh.version });
          toast({ message: done });
          await load();
        }
      }
    } catch (err) {
      toast({ message: errorMessage(err, "यह काम नहीं हो सका।") });
    }
    setBusy(false);
  }

  const writeDesk: AssignmentWrite = async (path, data, method = "post") => {
    if (busy) throw new ApiError("एक काम अभी चल रहा है।", 409);
    setBusy(true);
    try {
      if (!await flush()) throw new ApiError("पहले अपने बदलाव सहेजें।", 409);
      await api[method](path, { ...data, expectedVersion: s.current.version });
      toast({ message: "बदलाव सहेज दिया गया।" });
      if (!path.endsWith("/purge")) await load();
    } finally {
      setBusy(false);
    }
  };

  const reason = (title: string, text: string, confirm: string, path: string, done: string) =>
    setAsk({ title, text, confirm, field: { label: "Reason", type: "text" }, run: (r) => void act(path, () => ({ reason: r }), done) });

  const release = (note?: string) => act("release", (f) => ({ revisionId: f.working.id, contentHash: f.working.contentHash, correctionNote: note }), "Story publish हो गई है।");

  async function publicationPrompt(prompt: Ask, withdrawal = false) {
    if (!live || !meta) return setAsk(prompt);
    setBusy(true);
    try {
      const { data } = await api.get<{ data: { takedown: { pages: number; clips: number; printFiles: number; searchPages: number; oldCopies: number } } }>(
        `/api/admin/articles/${meta.id}/impact`, { stay: true });
      const { pages, clips, printFiles, searchPages, oldCopies } = data.takedown;
      const print = printFiles ? ` जुड़ी PDF ${printFiles}, उनके ${pages} पन्ने, ${clips} कटे हिस्से और खोज के ${searchPages} पन्ने।` : "";
      const followUp = oldCopies ? " पुरानी PDF के सीधे लिंक की जाँच करें।" : "";
      const action = printFiles ? withdrawal ? " ये सब वेबसाइट से हटेंगे।" : " छपी प्रति बदलने के लिए सुधारी हुई PDF चढ़ाएँ।" : "";
      setAsk({ ...prompt, text: `${prompt.text}${print}${action}${followUp}` });
    } catch (err) {
      toast({ message: errorMessage(err, "जुड़े पन्नों की जानकारी नहीं मिली। दोबारा कोशिश करें।") });
    } finally {
      setBusy(false);
    }
  }

  const buttons: Record<StoryAction, { label: string; main?: boolean; blocked?: boolean; run: () => void }> = {
    "publish-now": {
      label: "Publish now",
      main: true,
      blocked: true,
      run: () =>
        void publicationPrompt({
          title: "Publish now",
          text: "खबर जाँच और मंज़ूरी के साथ तुरंत सबको दिखेगी।",
          confirm: "Publish now",
          field: live ? { label: "Correction note", type: "text" } : undefined,
          run: (note) => void act("publish-now", (f) => ({ expectedVersion: f.version, correctionNote: note || undefined }), "Story publish हो गई है।"),
        }),
    },
    submit: { label: "Send for review", run: () => void act("submit", (f) => ({ expectedVersion: f.version }), "Story review के लिए भेज दी गई है।") },
    approve: { label: "Approve", main: true, blocked: true, run: () => void act("approve", (f) => ({ expectedVersion: f.version }), "Story approve हो गई है।") },
    "request-changes": { label: "Request changes", run: () => reason("Request changes", "लिखने वाले को यह वजह दिखेगी।", "Request changes", "request-changes", "बदलाव माँगने का message भेज दिया गया है।") },
    reject: { label: "Reject", run: () => reason("Reject", "यह प्रति प्रकाशित नहीं होगी।", "Reject", "reject", "Story reject हो गई है।") },
    release: {
      label: live ? "Publish correction" : "Publish",
      main: true,
      blocked: true,
      run: () =>
        void publicationPrompt({
          title: live ? "Publish correction" : "Publish",
          text: "खबर तुरंत सबको दिखेगी।",
          confirm: live ? "Publish correction" : "Publish",
          field: live ? { label: "Correction note", type: "text" } : undefined,
          run: (note) => void release(note || undefined),
        }),
    },
    schedule: {
      label: "Schedule",
      blocked: true,
      run: () =>
        void publicationPrompt({
          title: "Schedule",
          text: "भारतीय समय लिखें।",
          confirm: "Schedule",
          field: { label: "Date and time", type: "datetime-local" },
          note: live ? { label: "Correction note" } : undefined,
          run: (at, note) =>
            void act("schedule", () => ({ publishAt: `${at}:00+05:30`, correctionNote: note || undefined }), "Publication schedule हो गई है।"),
        }),
    },
    unschedule: { label: "Cancel schedule", run: () => void act("unschedule", () => ({}), "Schedule cancel हो गया है।") },
    withdraw: { label: "Withdraw", run: () => void publicationPrompt({
      title: "Withdraw",
      text: "खबर और उसका खोज नतीजा तुरंत हटेंगे। पहले से डाउनलोड की गई प्रतियाँ लोगों के पास रहेंगी।",
      confirm: "Withdraw",
      field: { label: "Reason", type: "text" },
      run: (reason) => void act("withdraw", () => ({ reason }), "Story withdraw हो गई है।"),
    }, true) },
  };

  async function cover(file: File) {
    setBusy(true);
    try {
      const featuredImage = await uploadFile("image", file);
      // The description and credit belong to the picture being replaced.
      change(s.current.draft.featuredImage ? { featuredImage, imageAlt: "", imageCredit: "", imageCaption: "" } : { featuredImage });
    } catch (err) {
      toast({ message: errorMessage(err, "तस्वीर अपलोड नहीं हो सकी।") });
    }
    setBusy(false);
  }

  const tags = (label: string, kind: "regions" | "communities" | "categories" | "tags", key: "regionIds" | "communityIds" | "categoryIds" | "tagIds") => (
    <TagPicker
      label={label}
      options={options[kind]}
      selectedIds={draft[key].map(String)}
      onSelectedChange={(ids) => change({ [key]: ids.map(Number) })}
      onOptionsChange={(next) => setOptions((o) => ({ ...o, [kind]: next }))}
      endpoint={kind === "tags" ? undefined : `/api/${kind}`}
    />
  );

  const [chip, chipText]: [Status, string?] = meta?.publication === "WITHDRAWN" ? ["withdrawn"] : stateChip(working?.state);

  return (
    <>
      <PageHeader title={meta ? "Story" : "Add story"}>
        {editable && <p role="status" className="self-center text-meta font-semibold">
          {saveText[save]}
        </p>}
        <StatusChip status={chip}>{chipText}</StatusChip>
        {meta && (
          <Link href={`/admin/articles/${meta.id}/revisions`} className={buttonClass("secondary")}>
            Revision history
          </Link>
        )}
      </PageHeader>

      {localCopy && editable && <div className="mb-4">
        <Notice tone="info" action={<Button variant="secondary" onClick={() => {
          const { version, ...copy } = localCopy;
          setLocalCopy(null);
          if (s.current.id && version !== s.current.version) {
            s.current.conflict = true;
            setSave("conflict");
          }
          change(copy);
          setGeneration((value) => value + 1);
        }}>Restore my draft</Button>}>इस टैब में एक अधूरी प्रति है।</Notice>
      </div>}
      {save === "conflict" && (
        <div className="mb-4 flex flex-col gap-3">
          <Notice tone="error">
            <p className="font-bold">किसी और ने इसी बीच यह खबर बदल दी।</p>
            <p>आपका लिखा इसी पन्ने पर है और अभी सहेजा नहीं गया। पहले उनकी प्रति देखें, फिर तय करें।</p>
          </Notice>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => fetchMeta().then(setTheirs, (err) => toast({ message: errorMessage(err, "उनकी प्रति नहीं मिली।") }))}>
              View changes
            </Button>
            <Button variant="secondary" onClick={() => navigator.clipboard.writeText(`${draft.title}\n\n${draft.content}`).then(() => toast({ message: "आपका लिखा copy हो गया है।" }))}>
              Copy my text
            </Button>
            {theirs && (
              <Button
                onClick={() => {
                  Object.assign(s.current, { version: theirs.version, conflict: false });
                  setTheirs(null);
                  void flush();
                }}
              >
                Save my version
              </Button>
            )}
          </div>
          {theirs && (
            <section aria-label="Their version" className="border border-border-dark bg-paper p-4">
              <p className="font-heading text-headline-story">{theirs.working.title}</p>
              <div className="article-content" dangerouslySetInnerHTML={{ __html: articleHtml(toHtml(theirs.working.content ?? "")) }} />
            </section>
          )}
        </div>
      )}
      {save === "failed" && (
        <div className="mb-4">
          <Notice tone="error" action={<Button variant="secondary" onClick={() => void flush()}>Try again</Button>}>
            {saveError}
          </Notice>
        </div>
      )}
      {working?.reason && working.state === "CHANGES_REQUESTED" && (
        <div className="mb-4">
          <Notice tone="warning">Requested changes {working.reason}</Notice>
        </div>
      )}
      {working?.publishAt && working.state === "SCHEDULED" && (
        <div className="mb-4">
          <Notice tone="info">{formatDateTime(working.publishAt, "long")} पर प्रकाशित होगी।</Notice>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {editable ? <div className="flex min-w-0 flex-col gap-6">
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
          <Field label="Title" help={draft.title ? `${[...draft.title].length} characters` : "शीर्षक लिखते ही मसौदा अपने आप सहेजने लगेगा।"}>
            {(p) => <Textarea {...p} rows={2} value={draft.title} onChange={(e) => change({ title: e.target.value.replace(/\n/g, " ") })} className="font-heading text-headline-story" />}
          </Field>
          <RichText key={generation} label="Story" value={draft.content} editable={!busy} canUpload={canUpload} onChange={(content) => change({ content })} />
          <Field label="Summary">{(p) => <Textarea {...p} rows={3} value={draft.excerpt} onChange={(e) => change({ excerpt: e.target.value })} />}</Field>
          <Field label="Author">{(p) => <Input {...p} value={draft.author} onChange={(e) => change({ author: e.target.value })} />}</Field>

          {canUpload && <Field label="Main photo" help="JPEG, PNG या WebP, 15 MB तक।">
            {(p) => <Input {...p} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => e.target.files?.[0] && void cover(e.target.files[0])} />}
          </Field>}
          {draft.featuredImage && (
            <div className="flex flex-col gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- storage host is deployment config */}
              <img src={getImageUrl(draft.featuredImage)} alt={draft.imageAlt} className="max-h-60 self-start border border-border-dark" />
              <Field label="Image description">{(p) => <Input {...p} value={draft.imageAlt} onChange={(e) => change({ imageAlt: e.target.value })} />}</Field>
              <Field label="Photo caption">{(p) => <Input {...p} maxLength={500} value={draft.imageCaption} onChange={(e) => change({ imageCaption: e.target.value })} />}</Field>
              <Field label="Photo credit">{(p) => <Input {...p} value={draft.imageCredit} onChange={(e) => change({ imageCredit: e.target.value })} />}</Field>
              <Button variant="text" className="self-start" onClick={() => change({ featuredImage: "", imageAlt: "", imageCredit: "", imageCaption: "" })}>
                Remove photo
              </Button>
            </div>
          )}

          {tags("Community", "communities", "communityIds")}
          {tags("Region", "regions", "regionIds")}
          {tags("Category", "categories", "categoryIds")}
          {options.tags.length > 0 && tags("Tags", "tags", "tagIds")}
          <SubjectPicker key={`subjects-${generation}`} selected={draft.subjectIds} initial={meta?.subjectOptions ?? []} change={(subjectIds) => change({ subjectIds })} />

          </fieldset>
          {meta && can("article.classify") && (!live || can("publication.correct")) && (
            <PageLinks articleId={meta.id} links={meta.pages ?? []} save={async (path, data) => {
              setBusy(true);
              try {
                if (!await flush()) throw new ApiError("पहले मसौदा सहेजें।", 409);
                await api.put(path, { ...data, expectedVersion: s.current.version });
                await load();
              } finally { setBusy(false); }
            }} />
          )}
        </div> : (
          <article className="min-w-0 break-words">
            <h2 className="font-heading text-headline-story">{draft.title}</h2>
            {draft.excerpt && <p>{draft.excerpt}</p>}
            {draft.author && <p className="text-meta">{draft.author}</p>}
            {draft.featuredImage && <figure>
              {/* eslint-disable-next-line @next/next/no-img-element -- served by the media API */}
              <img src={getImageUrl(draft.featuredImage)} alt={draft.imageAlt} className="max-h-60" />
              {(draft.imageCaption || draft.imageCredit) && <figcaption>{draft.imageCaption} {draft.imageCredit}</figcaption>}
            </figure>}
            <div className="article-content" dangerouslySetInnerHTML={{ __html: articleHtml(draft.content) }} />
          </article>
        )}

        <div className="min-w-0">
        {editable && <aside aria-label="Preview">
          <p className="mb-1.5 font-bold">Mobile preview</p>
          <div tabIndex={0} role="region" aria-label="Mobile preview" className="max-h-[32rem] overflow-y-auto break-words border border-border-dark bg-paper p-4">
            <p className="font-heading text-headline-story">{draft.title || "Headline preview"}</p>
            <div className="article-content mt-2" dangerouslySetInnerHTML={{ __html: articleHtml(draft.content) }} />
          </div>
        </aside>}
        {meta && !meta.deletedAt && (
          <>
            <Assignments id={meta.id} kind="articles" assignments={meta.assignments ?? []} edit={can("article.assign")} write={writeDesk} />
            {working && <StoryReview article={meta} write={writeDesk} />}
          </>
        )}
        </div>
      </div>

      {meta && <StoryMaintenance article={meta} disabled={busy || save !== "saved"} write={writeDesk} />}
        {!meta?.deletedAt && blockers.length > 0 && (
          <Notice tone="warning">
            <p className="font-bold">Approval checks</p>
            <ul className="list-disc pl-5">
              {blockers.map((b) => (
                <li key={b.code}>{b.messageHi || b.message}</li>
              ))}
            </ul>
          </Notice>
        )}
        <div className={`z-10 mt-4 flex flex-wrap gap-3 border-t-2 border-charcoal bg-cream py-4 ${actions.length ? "lg:sticky lg:bottom-0" : ""}`}>
          {actions.map((a) => (
            <Button key={a} variant={buttons[a].main ? "primary" : "secondary"} disabled={busy || save === "conflict" || (buttons[a].blocked && blockers.length > 0)} onClick={buttons[a].run}>
              {buttons[a].label}
            </Button>
          ))}
          {!meta?.deletedAt && blockers.length > 0 && <p className="hidden self-center text-meta lg:block">
            Publication checks {blockers[0].messageHi || blockers[0].message}{blockers.length > 1 && ` (and ${blockers.length - 1} more)`}
          </p>}
          <Button asChild variant="text" className="sm:ml-auto">
            <Link href="/admin/articles">Story list</Link>
          </Button>
        </div>
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}
