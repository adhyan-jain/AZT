"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import RichText from "@/components/admin/rich-text";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/fields";
import { cn } from "@/lib/cn";
import { blockLabels, newBlock, type HomeBlock } from "@/lib/home-blocks";
import type { NavGroup, NavItem } from "@/lib/nav";
import type { StoryCircle } from "@/lib/reader-stories";
import type { Seo } from "@/lib/site-content";
import { AssetPicker, Choice, Line, Move, Paragraph, ist, localInput, move, siteDesk, useDesk } from "./site-fields";
import { StoryPicker } from "./story-picker";
import { StoryCircles } from "./story-circles";

export const documents = {
  home: "Home page", menus: "Menus", footer: "Footer", notice: "Notice bar",
  social: "Social links", seo: "Search and sharing", publication: "Newspaper details",
};
export type Section = keyof typeof documents | "page";
export type Payload = {
  blocks?: HomeBlock[]; stories?: StoryCircle[]; groups?: NavGroup[]; links?: NavItem[];
  title?: string; tagline?: string; description?: string; body?: string; details?: string;
  text?: string; start?: string | null; end?: string | null;
  picture?: string | null; shareText?: string; seo?: Seo;
};
const labels = Object.entries(blockLabels).map(([value, label]) => ({ value, label }));

function Links({ rows, set, field, errors }: { rows: NavItem[]; set: (rows: NavItem[]) => void; field: string; errors: Record<string, string> }) {
  const change = (index: number, patch: Partial<NavItem>) => set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <div className="space-y-3">
    {rows.map((row, i) => <div key={i} className="grid gap-2 border-l-2 border-border pl-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
      <Line label="Link label" value={row.label} required onChange={(e) => change(i, { label: e.target.value })} error={errors[`${field}.${i}.label`]} />
      <Line label="Link" placeholder="/events or https://…" value={row.href} required onChange={(e) => change(i, { href: e.target.value })}
        error={errors[`${field}.${i}.href`] ? /^(\/|https:\/\/)/.test(row.href.trim()) ? errors[`${field}.${i}.href`] : "लिंक / या https:// से शुरू होना चाहिए।" : (row.href.trim() && rows.findIndex((other) => other.href.trim() === row.href.trim()) < i ? "यह लिंक ऊपर पहले से है।" : undefined)} />
      <div className="flex flex-wrap gap-2 sm:pt-7">
        <Move label={row.label || "Link"} index={i} length={rows.length} onMove={(to) => set(move(rows, i, to))} />
        <Button type="button" variant="text" aria-label={`Remove ${row.label || "link"}`} onClick={() => set(rows.filter((_, n) => n !== i))}>Remove</Button>
      </div>
    </div>)}
    {errors[field] && <p role="alert" className="text-newspaper-red">{errors[field]}</p>}
    <Button type="button" variant="secondary" onClick={() => set([...rows, { label: "", href: "" }])}>Add link</Button>
  </div>;
}

const storyBlocks = ["lead", "latest", "picks", "topic"];

function Blocks({ blocks, set, errors }: { blocks: HomeBlock[]; set: (rows: HomeBlock[]) => void; errors: Record<string, string> }) {
  const listId = useId();
  const [open, setOpen] = useState<number>();
  const { data: options } = useDesk<{ collections: { slug: string; label: string; type: string; hidden: boolean }[] }>(`${siteDesk}/options`);
  const change = (index: number, patch: Partial<HomeBlock>) => set(blocks.map((row, i) => i === index ? { ...row, ...patch } : row));
  const focus = (index: number) => requestAnimationFrame(() => document.getElementById(`${listId}-${index}`)?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus());
  return <div className="space-y-3">
    <p className="text-muted">Add link</p>
    <ol className="divide-y divide-border-dark border border-border-dark bg-paper">
      {blocks.map((block, i) => {
        const field = `blocks.${i}`;
        const wrong = Object.keys(errors).some((key) => key.startsWith(`${field}.`));
        const expanded = open === i || wrong;
        const title = block.title || "New section";
        return <li key={i} id={`${listId}-${i}`}>
          <div className="flex flex-wrap items-center gap-2 p-2">
            <button type="button" aria-expanded={expanded} aria-controls={`${listId}-${i}-body`} onClick={() => setOpen(open === i ? undefined : i)}
              className="flex min-h-12 min-w-0 flex-1 basis-48 items-center gap-3 rounded-control px-2 text-left hover:bg-cream-dark">
              <ChevronDown aria-hidden className={cn("size-5 shrink-0 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
              <span className="min-w-0"><span className={cn("block font-bold", block.hidden && "text-muted")}>{title}</span>
                {title !== blockLabels[block.type] && <span className="block text-meta text-muted">{blockLabels[block.type]}</span>}</span>
            </button>
            <div className="flex items-center gap-2">
              <Checkbox label={<>Show<span className="sr-only">, {title}</span></>} checked={!block.hidden} onCheckedChange={(value) => change(i, { hidden: value !== true })} />
              <Move label={title} index={i} length={blocks.length} onMove={(to) => {
                set(move(blocks, i, to));
                setOpen(open === i ? to : open === to ? i : open);
                focus(to);
              }} />
            </div>
          </div>
          {expanded && <div id={`${listId}-${i}-body`} className="space-y-4 border-t border-border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Line label="Name on website" value={block.title} required onChange={(e) => change(i, { title: e.target.value })} error={errors[`${field}.title`]} />
              <Choice label="Content to show" value={block.type} options={labels} onChange={(e) => {
                const type = e.target.value as HomeBlock["type"];
                change(i, { type, title: blockLabels[type], feed: type === "topic" ? "communities" : null, collectionSlug: null, pinnedIds: storyBlocks.includes(type) ? block.pinnedIds : [] });
              }} />
              {block.type === "topic" && <Choice label="Story topic" value={block.collectionSlug ?? block.feed ?? "communities"}
                options={[{ value: "communities", label: "All communities" }, { value: "regions", label: "All regions" },
                  ...(block.collectionSlug && !options?.collections.some((row) => row.slug === block.collectionSlug) ? [{ value: block.collectionSlug, label: block.collectionSlug }] : []),
                  ...(options?.collections ?? []).filter((row) => row.type !== "GALLERY").map((row) => ({ value: row.slug, label: row.label }))]}
                onChange={(e) => {
                  const value = e.target.value;
                  change(i, value === "communities" || value === "regions" ? { feed: value, collectionSlug: null } : { feed: null, collectionSlug: value });
                }} />}
              <Line label="Maximum stories" type="number" min={1} max={30} required value={block.limit || ""} onChange={(e) => change(i, { limit: +e.target.value })} error={errors[`${field}.limit`]} />
            </div>
            {storyBlocks.includes(block.type) && <StoryPicker ids={block.pinnedIds} onChange={(pinnedIds) => change(i, { pinnedIds })}
              error={Object.keys(errors).some((key) => key.startsWith(`${field}.pinnedIds`)) ? "चुनी हुई खबरें जाँचें।" : undefined} />}
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-bold">More options</summary>
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice label="When this section is empty" value={block.fallback} onChange={(e) => change(i, { fallback: e.target.value as HomeBlock["fallback"] })}
                  options={[{ value: "latest", label: "Show latest stories" }, { value: "hide", label: "Hide this section" }]} />
                <Line label="Hide after (India time)" type="datetime-local" value={localInput(block.expiresAt)} onChange={(e) => change(i, { expiresAt: ist(e.target.value) })} />
              </div>
            </details>
            <Button type="button" variant="danger" onClick={() => { setOpen(undefined); set(blocks.filter((_, n) => n !== i)); }}>Remove section</Button>
          </div>}
        </li>;
      })}
    </ol>
    <Button type="button" variant="secondary" disabled={blocks.length >= 30} onClick={() => { set([...blocks, newBlock()]); setOpen(blocks.length); focus(blocks.length); }}>Add section</Button>
  </div>;
}

export function DocumentFields({ section, value, set, errors }: { section: Section; value: Payload; set: (next: Payload) => void; errors: Record<string, string> }) {
  const patch = (next: Payload) => set({ ...value, ...next });
  const seo = section === "page" ? value.seo : value;
  const patchSeo = (next: Partial<Seo>) => section === "page" ? patch({ seo: { ...value.seo!, ...next } }) : patch(next);
  const error = (key: string) => errors[section === "page" ? `seo.${key}` : key];
  return <div className="space-y-4">
    {section === "home" && <>
      <StoryCircles circles={value.stories ?? []} set={(stories) => patch({ stories })} errors={errors} />
      <Blocks blocks={value.blocks ?? []} set={(blocks) => patch({ blocks })} errors={errors} />
    </>}
    {(section === "menus" || section === "footer") && <>
      {section === "footer" && <Paragraph label="Introduction" value={value.description ?? ""} onChange={(e) => patch({ description: e.target.value })} error={errors.description} />}
      {(value.groups ?? []).map((group, index, groups) => {
        const change = (next: NavGroup) => patch({ groups: groups.map((g, i) => index === i ? next : g) });
        return <fieldset key={index} className="space-y-3 border border-border p-3">
          <legend className="px-1 font-bold">{group.label || "New group"}</legend>
          <Line label="Group name" value={group.label} required onChange={(e) => change({ ...group, label: e.target.value })} error={errors[`groups.${index}.label`]} />
          {section === "menus" && <Checkbox label="Show in full menu only" checked={group.fullOnly ?? false} onCheckedChange={(checked) => change({ ...group, fullOnly: checked === true })} />}
          <Links rows={group.items} set={(items) => change({ ...group, items })} field={`groups.${index}.items`} errors={errors} />
          <div className="flex flex-wrap gap-2">
            <Move label={group.label || "Group"} index={index} length={groups.length} onMove={(to) => patch({ groups: move(groups, index, to) })} />
            <Button type="button" variant="text" onClick={() => patch({ groups: groups.filter((_, i) => i !== index) })}>Remove group</Button>
          </div>
        </fieldset>;
      })}
      {errors.groups && <p role="alert" className="text-newspaper-red">समूहों के नाम अलग रखें।</p>}
      <Button type="button" variant="secondary" onClick={() => patch({ groups: [...(value.groups ?? []), { label: "", items: [] }] })}>Add group</Button>
    </>}
    {section === "social" && <Links rows={value.links ?? []} set={(links) => patch({ links })} field="links" errors={errors} />}
    {section === "notice" && <>
      <Paragraph label="Notice" value={value.text ?? ""} maxLength={500} onChange={(e) => patch({ text: e.target.value })} error={errors.text} />
      <Line label="Start time (India time)" type="datetime-local" value={localInput(value.start ?? null)} onChange={(e) => patch({ start: ist(e.target.value) })} error={errors.start} />
      <Line label="End time (India time)" type="datetime-local" value={localInput(value.end ?? null)} onChange={(e) => patch({ end: ist(e.target.value) })} error={errors.end} />
    </>}
    {section === "publication" && <>
      <Line label="Newspaper name" value={value.title ?? ""} required maxLength={300} onChange={(e) => patch({ title: e.target.value })} error={errors.title} />
      <Line label="Tagline" value={value.tagline ?? ""} maxLength={300} onChange={(e) => patch({ tagline: e.target.value })} error={errors.tagline} />
      <Paragraph label="Description" value={value.description ?? ""} maxLength={500} onChange={(e) => patch({ description: e.target.value })} error={errors.description} />
      <RichText label="Publication details" value={value.details ?? ""} onChange={(details) => patch({ details })} />
    </>}
    {section === "page" && <>
      <Line label="Title" value={value.title ?? ""} required onChange={(e) => patch({ title: e.target.value })} error={errors.title} />
      <RichText label="Page content" value={value.body ?? ""} onChange={(body) => patch({ body })} />
    </>}
    {(section === "seo" || section === "page") && <>
      <Line label="Search result title" value={seo?.title ?? ""} onChange={(e) => patchSeo({ title: e.target.value })} error={error("title")} />
      <Paragraph label="Search result description" value={seo?.description ?? ""} onChange={(e) => patchSeo({ description: e.target.value })} error={error("description")} />
      <Paragraph label="Sharing message" value={seo?.shareText ?? ""} onChange={(e) => patchSeo({ shareText: e.target.value })} error={error("shareText")} />
      <AssetPicker label="Sharing image" value={seo?.picture ?? null} onChange={(picture) => patchSeo({ picture })} error={error("picture")} />
    </>}
  </div>;
}
