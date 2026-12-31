"use client";

import { useState, type ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState, NoAccess, Notice } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { errorMessage, errorStatus, toError } from "@/lib/api";
import { formatDateTime } from "@/lib/issues";

export const adminApi = "/api/admin";
export const dateText = (date: string) => new Intl.DateTimeFormat("hi-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(date));
export const timeText = (date: string) => formatDateTime(date);
export const numberText = (n: number) => new Intl.NumberFormat("hi-IN").format(n);

export function State<T>({ request, children }: {
  request: { data?: T; error?: unknown; reload: () => void }; children: (data: T) => ReactNode;
}) {
  if (errorStatus(request.error) === 403) return <NoAccess />;
  if (errorStatus(request.error) === 404) return <EmptyState title="रिकॉर्ड नहीं मिला" />;
  if (request.error) return <ErrorState message={errorMessage(request.error, "जानकारी नहीं खुली।")} onRetry={request.reload} />;
  if (request.data === undefined) return <LoadingState />;
  return children(request.data);
}

export function Panel({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return <section className="min-w-0 space-y-3 rounded-control border border-border bg-paper p-4">
    <h2 className="flex items-center gap-2 font-heading text-headline-list">{title}
      {!!count && <span className="rounded-control bg-newspaper-red px-2 font-body text-meta font-bold text-white">{numberText(count)}</span>}
    </h2>
    {children}
  </section>;
}

export function Choices<T extends string>({ options, selected, onChange }: {
  options: readonly { value: T; label: string }[]; selected: T; onChange: (key: T) => void;
}) {
  return <div role="group" aria-label="सूची चुनें" className="mb-4 flex flex-wrap gap-2">
    {options.map(({ value, label }) => <Button key={value} aria-pressed={selected === value} variant={selected === value ? "primary" : "secondary"}
      onClick={() => onChange(value)}>{label}</Button>)}
  </div>;
}

export function Pager({ previous, next }: { previous?: () => void; next?: () => void }) {
  if (!previous && !next) return null;
  return <nav aria-label="सूची के पेज" className="mt-3 flex flex-wrap gap-2">
    <Button variant="secondary" disabled={!previous} onClick={previous}>पिछला पेज</Button>
    <Button variant="secondary" disabled={!next} onClick={next}>अगला पेज</Button>
  </nav>;
}

const resources: Record<string, string> = {
  Article: "खबर", Edition: "अंक", EditionFile: "अंक की फ़ाइल", Event: "कार्यक्रम", EventEntry: "पंजीकरण",
  User: "खाता", Session: "लॉगिन", Invitation: "न्योता", Media: "फ़ोटो या फ़ाइल", Submission: "पाठक संदेश", Job: "सिस्टम का काम",
  SiteRevision: "वेबसाइट", AuditEvent: "बदलाव की सूची", AnalyticsDaily: "पाठक आँकड़े", OperationsSettings: "सेटिंग",
  ImportRun: "अंक के पन्ने", Candidate: "छपी खबर", SiteLinkCheck: "लिंक की जाँच", StoryFilter: "सहेजी हुई सूची",
  tags: "टैग", collections: "विषय", galleries: "गैलरी", videos: "वीडियो", timeline: "उपलब्धि", team: "टीम",
};
export const resourceLabel = (kind: string) => resources[kind] ?? "वेबसाइट";
export function resourceLink(kind: string, id: number | string) {
  if (kind === "Article") return `/admin/articles/${id}`;
  if (kind === "Submission") return `/admin/inbox/${id}`;
  if (kind === "Edition") return `/admin/editions/${id}`;
  if (kind === "Event") return `/admin/events/${id}`;
  if (kind === "Job") return "/admin/operations?state=DEAD";
  if (kind === "SiteRevision") return "/admin/site";
  return null;
}

const actions: Record<string, string> = {
  "editionFile.part": "फ़ाइल का हिस्सा चढ़ा", "auth.login": "लॉगिन किया", "auth.reauth": "पासवर्ड फिर डाला",
  "auth.invitation.accept": "न्योता माना", "auth.session.revoke": "लॉगिन बंद किया", "import.run.create": "पन्ने पढ़ना शुरू किया",
  "import.drafts": "खबरें बनाईं", "article.pages": "छपे पन्ने जोड़े", "event.asset.upload": "फ़ाइल जोड़ी", "event.open": "पंजीकरण खोला",
  "event.close": "पंजीकरण बंद किया", "event.photo.add": "फ़ोटो जोड़ी", "event.photo.remove": "फ़ोटो हटाई", "event.photo.update": "फ़ोटो बदली",
  "event.approve-results": "नतीजे मंज़ूर किए", "event.approve-gallery": "फ़ोटो मंज़ूर कीं", "event.complete": "पूरा किया",
  "event.postpone": "आगे बढ़ाया", "event.reschedule": "नया समय दिया", "event.entry.result": "नतीजा लिखा", "event.entry.attend": "हाज़िरी लगाई",
  "event.entry.self-withdraw": "अपना नाम वापस लिया", "event.entry.withdraw": "नाम वापस लिया", "site.activate": "वेबसाइट पर लगाया",
  "submission.staff.transition": "आगे बढ़ाया", "submission.staff.convert": "खबर बनाई",
  "submission.staff.request-details": "और जानकारी माँगी", "submission.staff.reopen": "फिर खोला", "submission.staff.note": "नोट लिखा",
  "site.links.queue": "जाँच शुरू की", "site.links.complete": "जाँच पूरी हुई", "user.status.set": "खाता चालू या बंद किया",
  "user.role.set": "भूमिका बदली", "user.grant.add": "अनुमति दी", "user.grant.revoke": "अनुमति हटाई", "user.invitation.create": "न्योता भेजा",
  "user.invitation.revoke": "न्योता रद्द किया", "operations.settings": "सेटिंग बदली",
};
const verbs: Record<string, string> = {
  create: "बनाया", update: "बदला", save: "सहेजा", edit: "बदला", assign: "काम सौंपा", unassign: "काम वापस लिया", transfer: "दूसरे को सौंपा",
  approve: "मंज़ूरी दी", release: "प्रकाशित किया", republish: "फिर प्रकाशित किया", publish: "प्रकाशित किया", publishNow: "प्रकाशित किया",
  archive: "छिपाया", restore: "वापस लाया", rollback: "पुराना रूप वापस लाया", delete: "हटाया", retry: "फिर चलाया", cancel: "रद्द किया",
  dead: "काम रुक गया", export: "सूची डाउनलोड की", withdraw: "वेबसाइट से हटाया", requestChanges: "सुधार माँगा", reject: "अस्वीकार किया",
  submit: "जाँच के लिए भेजा", schedule: "समय तय किया", unschedule: "तय समय हटाया", blocked: "काम रोका गया", upload: "अपलोड किया",
  receive: "मिला", register: "नाम लिखाया", accept: "मंज़ूर किया", decline: "मना किया", purge: "हमेशा के लिए मिटाया", redact: "निजी जानकारी मिटाई",
  duplicate: "दोहराव बताया", revoke: "इस्तेमाल रोका", replace: "नई फ़ाइल लगाई", complete: "अपलोड पूरा किया", verify: "जाँच पूरी की",
  retention: "पुराने आँकड़े हटाए", queue: "काम शुरू किया", prune: "सफ़ाई की",
};
export const actionLabel = (action: string) => actions[action] ?? verbs[action.split(".").at(-1) ?? ""] ?? "बदला";
export type AuditRow = {
  id: number; actorId: number | null; actorName: string | null; occurredAt: string; action: string; resourceType: string;
  resourceId: string | null; title: string | null; diff: Record<string, unknown> | null;
};
export const actorLabel = ({ actorId, actorName }: AuditRow) => actorName || (actorId ? "बिना नाम का खाता" : "अपने आप");

export function CsvDownload({ href, filename }: { href: string; filename: string }) {
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: string }>({});
  async function download() {
    setState({ busy: true });
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) throw toError(response.status, await response.json());
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ done: true });
    } catch (error) {
      setState({ error: errorMessage(error, "फ़ाइल डाउनलोड नहीं हुई।") });
    }
  }
  return <div className="space-y-2">
    <Button variant="secondary" busy={state.busy} onClick={() => void download()}>सूची डाउनलोड करें</Button>
    {state.error && <Notice tone="error">{state.error}</Notice>}
    {state.done && <p role="status">फ़ाइल डाउनलोड के लिए तैयार है।</p>}
  </div>;
}
