"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Notice, PageHeader } from "@/components/admin/page-parts";
import { actionLabel, actorLabel, adminApi, dateText, numberText, Panel, resourceLabel, State, timeText, type AuditRow } from "@/components/admin/operations-ui";
import { useDesk } from "@/components/admin/site-fields";
import { buttonClass } from "@/components/ui/button";
import { canOpenAdmin } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth";
import { useRouter } from "next/navigation";

type Block<T> = { data?: T; error?: string };
type Count = { count: number; rows: { id: number | string; title: string; href: string; date?: string }[]; missing?: boolean; start?: string; end?: string };
type Dashboard = Partial<Record<"tasks" | "approvals" | "due" | "names" | "jobs" | "rights" | "calendar", Block<Count>>> & {
  workload?: Block<{ id: number; name: string | null; count: number }[]>;
  activity?: Block<AuditRow[]>;
  filters?: Block<{ id: number; name: string; query: Record<string, string> }[]>;
};
const main = { approvals: "Waiting for My Approval", tasks: "My Tasks", names: "Names to Check", jobs: "Stuck Jobs" } as const;
const side = { due: "This Month's Issue", calendar: "This Week", rights: "Photo Permissions Ending Soon" } as const;
const kinds: [string, string][] = [["/admin/articles", "खबर"], ["/admin/editions", "अंक"], ["/admin/inbox", "संदेश"], ["/admin/events", "कार्यक्रम"], ["/admin/imports", "छपा नाम"]];
const shortcuts = [
  { key: "1", label: "Stories", href: "/admin/articles" },
  { key: "2", label: "Issues", href: "/admin/editions" },
  { key: "3", label: "Reader Messages", href: "/admin/inbox" },
  { key: "4", label: "New Story", href: "/admin/articles/new" },
] as const;

function Rows({ rows, names }: { rows: Count["rows"]; names?: boolean }) {
  return <ul className="divide-y divide-border">
    {rows.map((row, i) => <li key={`${row.href}-${row.id}-${i}`}>
      <Link href={row.href} className="-mx-2 flex min-h-12 items-center gap-3 rounded-control px-2 py-2 hover:bg-cream">
        <span className="min-w-0 flex-1 font-medium wrap-anywhere">{row.title}</span>
        <span className="shrink-0 text-meta text-muted">{names ? "नाम जाँचें" : row.date ? dateText(row.date) : kinds.find(([path]) => row.href.startsWith(path))?.[1]}</span>
      </Link>
    </li>)}
  </ul>;
}

/** A list with nothing in it gets no box of its own. */
function Lists({ titles, blocks }: { titles: Record<string, string>; blocks: Dashboard }) {
  return Object.entries(titles).map(([key, title]) => {
    const block = blocks[key as keyof typeof main | keyof typeof side];
    if (!block || (block.data && !block.data.count && !block.data.missing)) return null;
    const { data, error } = block;
    return <Panel key={key} title={title} count={data?.count}>
      {error && <Notice tone="error">{error}</Notice>}
      {data?.missing && <>
        <p>{dateText(data.start!)} से {dateText(new Date(+new Date(data.end!) - 1).toISOString())} का अंक अभी नहीं जोड़ा गया है।</p>
        <Link href="/admin/editions/new" className={buttonClass("secondary")}>अंक अपलोड करें</Link>
      </>}
      {!!data?.rows.length && data.count > 0 && <Rows rows={data.rows} names={key === "names"} />}
      {data && data.count > data.rows.length && key !== "jobs" && <p className="text-meta text-muted">और {numberText(data.count - data.rows.length)} बाकी</p>}
    </Panel>;
  });
}

export default function AdminHome() {
  const request = useDesk<Dashboard>(`${adminApi}/dashboard`);
  const { user, access } = useAuth();
  const router = useRouter();
  const available = shortcuts.filter(({ href }) => user && canOpenAdmin(href, user.role, access));
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.repeat
        || (event.target instanceof HTMLElement && (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)))) return;
      const link = shortcuts.find(({ key, href }) => event.code === `Digit${key}` && user && canOpenAdmin(href, user.role, access));
      if (!link) return;
      event.preventDefault();
      router.push(link.href);
    }
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [access, router, user]);
  return <>
    <PageHeader title="Dashboard">
      {user && canOpenAdmin("/admin/articles/new", user.role, access) && <Link className={buttonClass()} href="/admin/articles/new">नई खबर लिखें</Link>}
      {user && canOpenAdmin("/admin/editions/new", user.role, access) && <Link className={buttonClass("secondary")} href="/admin/editions/new">अंक अपलोड करें</Link>}
    </PageHeader>
    <State request={request}>{(blocks) => {
      const waiting = Object.keys(main).some((key) => {
        const block = blocks[key as keyof typeof main];
        return block?.error || block?.data?.count;
      });
      return <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="grid min-w-0 gap-4">
          {!waiting && <Panel title="Nothing Waiting"><p>नया काम आएगा तो यहाँ दिखेगा।</p></Panel>}
          <Lists titles={main} blocks={blocks} />
        </div>
        <div className="grid min-w-0 gap-4">
          <Lists titles={side} blocks={blocks} />
          {blocks.workload && (blocks.workload.error || !!blocks.workload.data?.length) && <Panel title="Stories per Person">
            {blocks.workload.error ? <Notice tone="error">{blocks.workload.error}</Notice> : <ul className="space-y-2">
              {blocks.workload.data?.map((row) => <li key={row.id} className="flex justify-between gap-3"><span>{row.name || `खाता ${row.id}`}</span>
                <span className="font-bold tabular-nums">{numberText(row.count)}</span></li>)}
            </ul>}
          </Panel>}
          {blocks.filters && (blocks.filters.error || !!blocks.filters.data?.length) && <Panel title="Saved Lists">
            {blocks.filters.error ? <Notice tone="error">{blocks.filters.error}</Notice> : <ul className="divide-y divide-border">
              {blocks.filters.data?.map((row) => <li key={row.id}><Link className="flex min-h-11 items-center underline"
                href={`/admin/articles?${new URLSearchParams(row.query)}`}>{row.name}</Link></li>)}
            </ul>}
          </Panel>}
          {blocks.activity && <Panel title="Recent Changes">
            {blocks.activity.error ? <Notice tone="error">{blocks.activity.error}</Notice> : <>
              <ul className="divide-y divide-border">
                {blocks.activity.data?.map((row) => <li key={row.id}><Link className="-mx-2 block rounded-control px-2 py-2 hover:bg-cream" href={`/admin/changes?record=${row.id}`}>
                  <span className="block font-medium wrap-anywhere">{row.title || resourceLabel(row.resourceType)}</span>
                  <span className="block text-meta text-muted">{actionLabel(row.action)}, {actorLabel(row)}, {timeText(row.occurredAt)}</span>
                </Link></li>)}
              </ul>
              <Link href="/admin/changes" className="inline-flex min-h-11 items-center underline">बदलाव देखें</Link>
            </>}
          </Panel>}
        </div>
      </div>;
    }}</State>
    {available.length > 0 && <p className="mt-6 hidden text-meta text-muted md:block">
      कीबोर्ड से खोलें: Alt + Shift के साथ {available.map(({ key, label }) => `${key} (${label})`).join(", ")}
    </p>}
  </>;
}
