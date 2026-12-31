"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DataTable, EmptyState, Notice, PageHeader, Toolbar } from "@/components/admin/page-parts";
import { adminApi, Choices, dateText, numberText, Pager, Panel, State, timeText } from "@/components/admin/operations-ui";
import { Choice, fieldErrors, Line, useDesk } from "@/components/admin/site-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { StatusChip, type Status } from "@/components/ui/chip";
import { Checkbox } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/use-unsaved";

const base = `${adminApi}/operations`;
const jobStates: Record<string, string> = { QUEUED: "कतार में", RUNNING: "चल रहा है", SUCCEEDED: "पूरा", DEAD: "रुका", CANCELLED: "रद्द" };
const jobTones: Record<string, Status> = { QUEUED: "scheduled", RUNNING: "processing", SUCCEEDED: "published", DEAD: "importFailed", CANCELLED: "withdrawn" };
const jobKinds: Record<string, string> = {
  "edition.prepare": "अंक की PDF तैयार करें", "import.page": "पन्ना पढ़ें", "import.assemble": "पढ़े पन्ने जोड़ें",
  "article.release": "खबर प्रकाशित करें", "site.activate": "वेबसाइट पर लगाएँ", "site.links": "लिंक जाँचें",
  "privacy.retention": "पुरानी निजी जानकारी हटाएँ",
  "submission.erase-files": "पाठक की फ़ाइल हटाएँ",
  "operations.cache.prune": "अस्थायी फ़ाइलें साफ़ करें", "operations.media.purge": "पुरानी मीडिया फ़ाइल मिटाएँ", "analytics.retention": "पुराने आँकड़े हटाएँ",
};
const tabs = [
  { value: "jobs", label: "Jobs" }, { value: "status", label: "Status" },
  { value: "orphans", label: "Unused Files" }, { value: "settings", label: "Settings" },
] as const;
type Tab = (typeof tabs)[number]["value"];
type Settings = { version: number; issueDay: number; ocrWorkers: number; cacheDays: number; cachePruneLimit: number; dailyExtractionJobs: number;
  analyticsDays?: number; publicAnalytics: boolean; cmsNotifications: boolean };
type Job = { id: number; type: string; status: string; attempts: number; maxAttempts: number; ageSeconds: number; lastError: string | null };
type Overall = { config: Settings; checkedAt: number; usedToday: number; featureFlags: Flag[];
  health: { issueDueSince: string | null; overdueStories: number; staleJobs: number; waitingJobs: number;
    overduePublications: number; missedPublications: number };
  backup: { state: "recorded"; finishedAt: string; bytes: number } | { state: "missing" | "unavailable" };
  workers: { kind: string; heartbeatAt: string; cacheAt: string | null; cacheBytes: number | null; cacheEntries: number | null }[];
  storage: { prefix: string; bytes: number; unknown: number }[] };
type Ask = { title: string; text: string; value: string; path: string; success: string };
type Flag = keyof Pick<Settings, "publicAnalytics" | "cmsNotifications">;
const flagNames: Record<Flag, string> = { publicAnalytics: "पाठक आँकड़े", cmsNotifications: "संपादन की सूचनाएँ" };

function bytes(value: number) {
  return new Intl.NumberFormat("hi-IN", { maximumFractionDigits: 1 }).format(value / 1048576) + " एमबी";
}
function age(seconds: number) {
  if (seconds < 60) return `${numberText(seconds)} सेकंड`;
  if (seconds < 3600) return `${numberText(Math.floor(seconds / 60))} मिनट`;
  if (seconds < 86400) return `${numberText(Math.floor(seconds / 3600))} घंटे`;
  return `${numberText(Math.floor(seconds / 86400))} दिन`;
}
function TypedConfirm({ ask, close, onDone }: { ask: Ask; close: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(ask.path, { confirmation: value });
      onDone();
    } catch (failure) {
      setError(errorMessage(failure, "काम पूरा नहीं हुआ।"));
    } finally {
      setBusy(false);
    }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
    <DialogContent title={ask.title} description={ask.text} closeDisabled={busy}>
      <form className="space-y-3" onSubmit={(event) => void submit(event)}>
        <p className="wrap-anywhere font-bold">{ask.value}</p>
        <Line label="ऊपर लिखा नाम या नंबर भरें" name="confirmation" required maxLength={120} value={value}
          onChange={(event) => setValue(event.target.value)} error={error || undefined} />
        {error && <p className="sr-only" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button variant="secondary" disabled={busy}>रहने दें</Button></DialogClose>
          <Button type="submit" busy={busy} disabled={value !== ask.value}>पुष्टि करें</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

function Jobs({ initial }: { initial: string }) {
  const [filter, setFilter] = useState({ state: Object.hasOwn(jobStates, initial) ? initial : "", kind: "" });
  const [pages, setPages] = useState<number[]>([]);
  const [ask, setAsk] = useState<Ask>();
  const [status, setStatus] = useState("");
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
  if (pages.length) query.set("before", String(pages.at(-1)));
  const request = useDesk<{ data: Job[]; before: number | null; counts: { status: string; count: number }[] }>(`${base}/jobs?${query}`, true);
  function confirm(job: Job, action: "retry" | "cancel") {
    setAsk({ title: action === "retry" ? "काम फिर चलाएँ?" : "काम रद्द करें?", text: "पुष्टि के लिए काम का नंबर लिखें।",
      value: String(job.id), path: `${base}/jobs/${job.id}/${action}`, success: action === "retry" ? "काम फिर कतार में है।" : "काम रद्द हो गया।" });
    setStatus("");
  }
  return <>
    <form className="mb-3" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      setFilter({ state: String(values.get("state")), kind: String(values.get("kind")) });
      setPages([]);
    }}>
      <Toolbar className="items-end">
        <Choice name="state" label="काम की स्थिति" defaultValue={filter.state} options={[{ value: "", label: "सभी" },
          ...Object.entries(jobStates).map(([value, label]) => ({ value, label }))]} />
        <Button type="submit">दिखाएँ</Button>
        <Button variant="secondary" onClick={request.reload}>ताज़ा करें</Button>
      </Toolbar>
      <details><summary className="cursor-pointer py-2.5">और फ़िल्टर</summary>
        <Choice label="काम का प्रकार" name="kind" options={[{ value: "", label: "सभी" },
          ...Object.entries(jobKinds).map(([value, label]) => ({ value, label }))]} />
      </details>
    </form>
    {status && <Notice tone="success">{status}</Notice>}
    <State request={request}>{({ data, before, counts }) => <>
      {counts.length > 0 && <p className="mb-3">{counts.map((row) => `${jobStates[row.status]} ${numberText(row.count)}`).join(", ")}</p>}
      <DataTable caption="काम की कतार" rows={data} rowKey={(row) => row.id} empty={{ title: "कोई काम नहीं मिला" }} columns={[
        { label: "काम", cell: (row) => <>{jobKinds[row.type] ?? "सिस्टम का काम"} <span className="text-muted">#{row.id}</span></> },
        { label: "स्थिति", cell: (row) => <StatusChip status={jobTones[row.status]}>{jobStates[row.status]}</StatusChip> },
        { label: "कब", cell: (row) => `${age(row.ageSeconds)} पहले` },
        { label: "कोशिशें", cell: (row) => `${row.maxAttempts} में से ${row.attempts}` },
        ...(data.some(({ lastError }) => lastError) ? [{ label: "आखिरी दिक्कत", cell: (row: Job) => row.lastError || "—" }] : []),
        ...(data.some(({ status: state }) => state === "DEAD") ? [{ label: "क्या करें", plain: true, cell: (row: Job) => row.status === "DEAD" && <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => confirm(row, "retry")}>फिर चलाएँ</Button>
          <Button variant="secondary" onClick={() => confirm(row, "cancel")}>रद्द करें</Button>
        </div> }] : []),
      ]} />
      <Pager previous={pages.length ? () => setPages(pages.slice(0, -1)) : undefined} next={before ? () => setPages([...pages, before]) : undefined} />
    </>}</State>
    {ask && <TypedConfirm ask={ask} close={() => setAsk(undefined)} onDone={() => { setStatus(ask.success); setAsk(undefined); request.reload(); }} />}
  </>;
}

function Orphans() {
  const [pages, setPages] = useState<string[]>([]);
  const [ask, setAsk] = useState<Ask>();
  const [status, setStatus] = useState("");
  const request = useDesk<{ data: { name: string; createdAt: string }[]; after: string | null }>(
    `${base}/orphans${pages.length ? `?after=${encodeURIComponent(pages.at(-1)!)}` : ""}`, true);
  return <>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <p>सात दिन से पुरानी फ़ाइलें जो कहीं इस्तेमाल नहीं हो रहीं।</p>
      <Button variant="secondary" onClick={request.reload}>ताज़ा करें</Button>
    </div>
    {status && <Notice tone="success">{status}</Notice>}
    <State request={request}>{({ data, after }) => <>
      <DataTable caption="बिना इस्तेमाल की फ़ाइलें" rows={data} rowKey={(row) => row.name} empty={after ? { title: "इस पेज पर ऐसी कोई फ़ाइल नहीं है", text: "अगला पेज भी देखें।" } : { title: "ऐसी कोई फ़ाइल नहीं मिली" }} columns={[
        { label: "फ़ाइल का नाम", cell: (row) => <span className="wrap-anywhere">{row.name}</span> },
        { label: "जोड़ने की तारीख", cell: (row) => dateText(row.createdAt) },
        { label: "काम", plain: true, cell: (row) => <Button variant="secondary" onClick={() => {
          setStatus("");
          setAsk({ title: "फ़ाइल हमेशा के लिए मिटाएँ?", text: "पुष्टि के लिए पूरा नाम लिखें। हटाने से पहले फ़ाइल की फिर जाँच होगी।",
            value: row.name, path: `${base}/orphans/${encodeURIComponent(row.name)}/purge`, success: "फ़ाइल हटाने का काम कतार में है।" });
        }}>मिटाएँ</Button> },
      ]} />
      <Pager previous={pages.length ? () => setPages(pages.slice(0, -1)) : undefined} next={after ? () => setPages([...pages, after]) : undefined} />
    </>}</State>
    {ask && <TypedConfirm ask={ask} close={() => setAsk(undefined)} onDone={() => { setStatus(ask.success); setAsk(undefined); request.reload(); }} />}
  </>;
}

function SystemStatus({ data, reload }: { data: Overall; reload: () => void }) {
  const [prune, setPrune] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  const cache = data.workers.find(({ kind }) => kind === "extraction");
  async function queue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPrune({ busy: true });
    try {
      await api.post(`${base}/cache/prune`, { limit: Number(values.get("limit")) });
      setPrune({ done: true });
    } catch (error) {
      setPrune({ error: errorMessage(error, "सफ़ाई शुरू नहीं हुई।") });
    }
  }
  return <div className="space-y-4">
    <Button variant="secondary" onClick={reload}>ताज़ा करें</Button>
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="System Health">
        {data.health.staleJobs > 0 && <Notice tone="warning">समय सीमा बीतने पर भी {numberText(data.health.staleJobs)} काम चल रहे हैं।</Notice>}
        {data.health.overduePublications > 0 && <Notice tone="warning">{numberText(data.health.overduePublications)} प्रकाशन तय समय से पीछे हैं।</Notice>}
        {data.health.missedPublications > 0 && <Notice tone="warning">{numberText(data.health.missedPublications)} प्रकाशन छूट गए। तय समय और कतार जाँचें।</Notice>}
        {data.workers.length ? <ul className="space-y-2">{data.workers.map((row) => <li key={row.kind} className="flex flex-wrap items-center justify-between gap-2">
          <span>{row.kind === "extraction" ? "पन्ने पढ़ने वाला" : "वेबसाइट के काम"}<span className="block text-meta text-muted">आखिरी बार {timeText(row.heartbeatAt)}</span></span>
          {data.checkedAt - +new Date(row.heartbeatAt) < 300_000 ? <StatusChip status="published">चल रहा है</StatusChip> : <StatusChip status="importFailed">रुका हुआ</StatusChip>}
        </li>)}</ul> : <EmptyState title="अभी कोई स्थिति दर्ज नहीं है" />}
      </Panel>
      <Panel title="Publication and Queue">
        <dl className="space-y-2">
          <div><dt className="font-bold">इस महीने का अंक</dt><dd>{data.health.issueDueSince
            ? `${dateText(data.health.issueDueSince)} से प्रकाशन बाकी है।` : "प्रकाशित है।"}</dd></div>
          <div><dt className="font-bold">तय समय पर खबरें नहीं छपीं</dt><dd>{numberText(data.health.overdueStories)}</dd></div>
          <div><dt className="font-bold">चल रहे कामों की समय सीमा बीती</dt><dd>{numberText(data.health.staleJobs)}</dd></div>
          <div><dt className="font-bold">कतार में दो मिनट से ज़्यादा इंतज़ार</dt><dd>{numberText(data.health.waitingJobs)}</dd></div>
        </dl>
      </Panel>
      <Panel title="File Storage">
        <dl className="space-y-2">{data.storage.map(({ prefix, bytes: size, unknown }) => <div key={prefix} className="flex flex-wrap justify-between gap-2">
          <dt>{({ "editions/": "अंक", "submissions/": "पाठक संदेश", "events/": "कार्यक्रम", "media/": "फ़ोटो और फ़ाइलें" })[prefix]}</dt><dd>{bytes(size)}
            {unknown > 0 && ` (${numberText(unknown)} फ़ाइलें गिनी नहीं गईं)`}</dd>
        </div>)}</dl>
      </Panel>
      <Panel title="Temporary Page Files">
        <p>{cache?.cacheAt && cache.cacheBytes !== null && cache.cacheEntries !== null
          ? `${numberText(cache.cacheEntries)} फ़ाइलें, ${bytes(cache.cacheBytes)}` : "आकार अभी पता नहीं है।"}</p>
        <p>{data.config.cacheDays} दिन से पुरानी फ़ाइलें हटाने से जगह खाली होगी। खबरों पर कोई असर नहीं पड़ेगा।</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void queue(event)}>
          <Line label="ज़्यादा से ज़्यादा कितनी" name="limit" type="number" required min={1} max={data.config.cachePruneLimit}
            defaultValue={data.config.cachePruneLimit} error={prune.error} />
          <Button type="submit" busy={prune.busy}>सफ़ाई शुरू करें</Button>
        </form>
        {prune.done && <Notice tone="success">सफ़ाई शुरू हो गई।</Notice>}
      </Panel>
      <Panel title="Today's Usage">
        <p>पढ़ने के लिए {numberText(data.usedToday)} पन्ने भेजे गए। एक दिन की सीमा {numberText(data.config.dailyExtractionJobs)} है।</p>
      </Panel>
      <RetentionReport />
      <Panel title="Backups">
        <p>{data.backup.state === "recorded" ? `आखिरी बैकअप ${timeText(data.backup.finishedAt)}, ${bytes(data.backup.bytes)}`
          : data.backup.state === "missing" ? "अभी तक कोई बैकअप नहीं लिया गया।" : "बैकअप की जानकारी नहीं खुली।"}</p>
      </Panel>
    </div>
  </div>;
}

function RetentionReport() {
  const report = useDesk<{ submissions: number; entries: number; minors: number }>(`${base}/retention`);
  return <Panel title="Data Retention">
    <State request={report}>{({ submissions, entries, minors }) => <>
      <p>अगली सफ़ाई में हटने वाली निजी जानकारी</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3">
        <dt>पाठक संदेश</dt><dd>{numberText(submissions)}</dd>
        <dt>वयस्क पंजीकरण</dt><dd>{numberText(entries)}</dd>
        <dt>बच्चों के पंजीकरण</dt><dd>{numberText(minors)}</dd>
      </dl>
    </>}</State>
  </Panel>;
}

function SettingsForm({ data, reload }: { data: Overall; reload: () => void }) {
  const { config } = data;
  const [save, setSave] = useState<{ busy?: boolean; error?: unknown; done?: boolean }>({});
  const [version, setVersion] = useState(config.version);
  const [advanced, setAdvanced] = useState(false);
  const errors = fieldErrors(save.error);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSave({ busy: true });
    try {
      const result = await api.put<{ data: Settings }>(`${base}/settings`, {
        version, issueDay: Number(fields.get("issueDay")), ocrWorkers: Number(fields.get("ocrWorkers")), cacheDays: Number(fields.get("cacheDays")),
        cachePruneLimit: Number(fields.get("cachePruneLimit")), dailyExtractionJobs: Number(fields.get("dailyExtractionJobs")),
        analyticsDays: Number(fields.get("analyticsDays")),
        publicAnalytics: fields.has("publicAnalytics"), cmsNotifications: fields.has("cmsNotifications"),
      });
      setVersion(result.data.version);
      setSave({ done: true });
    } catch (error) {
      setSave({ error });
      focusFirstInvalid();
    }
  }
  return <form className="max-w-3xl space-y-4" onSubmit={(event) => void submit(event)}>
    {save.done && <Notice tone="success">सेटिंग सहेज दी गई।</Notice>}
    {!!save.error && <Notice tone="error" action={<Button variant="secondary" onClick={reload}>सेटिंग फिर खोलें</Button>}>
      {errorMessage(save.error, "सेटिंग नहीं सहेजी गई।")}
    </Notice>}
    <Panel title="Issues and Pages">
      <div className="grid gap-3 sm:grid-cols-2">
        <Line label="हर महीने नया अंक किस तारीख को" name="issueDay" type="number" required min={1} max={28} defaultValue={config.issueDay} error={errors.issueDay} />
        <Line label="एक दिन में ज़्यादा से ज़्यादा कितने पन्ने पढ़ें" name="dailyExtractionJobs" type="number" required min={1} max={10000}
          defaultValue={config.dailyExtractionJobs} error={errors.dailyExtractionJobs} />
      </div>
      <details open={advanced} onToggle={(event) => setAdvanced(event.currentTarget.open)} onInvalidCapture={() => setAdvanced(true)}>
        <summary className="cursor-pointer py-2.5">तकनीकी सेटिंग</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <Line label="एक साथ कितनी तस्वीरें पढ़ें" name="ocrWorkers" type="number" required min={1} max={8}
            defaultValue={config.ocrWorkers} error={errors.ocrWorkers} />
          <Line label="अस्थायी फ़ाइलें कितने दिन रखें" name="cacheDays" type="number" required min={1} max={365} defaultValue={config.cacheDays} error={errors.cacheDays} />
          <Line label="एक सफ़ाई में कितनी फ़ाइलें हटाएँ" name="cachePruneLimit" type="number" required min={1} max={10000}
            defaultValue={config.cachePruneLimit} error={errors.cachePruneLimit} />
        </div>
      </details>
    </Panel>
    <Panel title="Features On or Off">
      {data.featureFlags.map((key) => <Checkbox key={key} name={key} label={flagNames[key]} defaultChecked={config[key]} />)}
      <Line label="पाठकों के आँकड़े कितने दिन रखें" name="analyticsDays" type="number" required min={1} max={365}
        defaultValue={config.analyticsDays ?? 365} error={errors.analyticsDays} />
    </Panel>
    <Button type="submit" busy={save.busy}>सेटिंग सहेजें</Button>
  </form>;
}

export default function OperationsPage() {
  const search = useSearchParams();
  const [tab, setTab] = useState<Tab>("jobs");
  return <>
    <PageHeader title="System Jobs" />
    <Choices options={tabs} selected={tab} onChange={setTab} />
    {tab === "jobs" ? <Jobs initial={search.get("state") ?? ""} /> : tab === "orphans" ? <Orphans /> : <Overview tab={tab} />}
  </>;
}

function Overview({ tab }: { tab: "status" | "settings" }) {
  const request = useDesk<Overall>(base);
  return <State request={request}>{(data) => tab === "status" ? <SystemStatus data={data} reload={request.reload} />
    : <SettingsForm key={data.config.version} data={data} reload={request.reload} />}</State>;
}
