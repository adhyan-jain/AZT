"use client";

import { useId, useState } from "react";
import RichText from "@/components/admin/rich-text";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/fields";
import { blockLabels, newBlock, type HomeBlock } from "@/lib/home-blocks";
import type { NavGroup, NavItem } from "@/lib/nav";
import type { Seo } from "@/lib/site-content";
import { AssetPicker, Choice, Line, Move, Paragraph, ist, localInput, move, splitIds, siteDesk, useDesk } from "./site-fields";

export const documents = {
  home: "मुखपृष्ठ", menus: "मेन्यू", footer: "पादलेख", notice: "सूचना",
  social: "सोशल लिंक", seo: "खोज और साझा करना", publication: "प्रकाशन विवरण",
};
export type Section = keyof typeof documents | "page";
export type Payload = {
  blocks?: HomeBlock[]; groups?: NavGroup[]; links?: NavItem[];
  title?: string; description?: string; body?: string; details?: string;
  text?: string; start?: string | null; end?: string | null;
  picture?: string | null; shareText?: string; seo?: Seo;
};
const labels = Object.entries(blockLabels).map(([value, label]) => ({ value, label }));

function Links({ rows, set, field, errors }: { rows: NavItem[]; set: (rows: NavItem[]) => void; field: string; errors: Record<string, string> }) {
  const change = (index: number, patch: Partial<NavItem>) => set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <div className="space-y-3">
    {rows.map((row, i) => <div key={i} className="grid gap-2 border-l-2 border-border pl-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Line label="लिंक का नाम" value={row.label} required onChange={(e) => change(i, { label: e.target.value })} error={errors[`${field}.${i}.label`]} />
      <Line label="पता" value={row.href} required onChange={(e) => change(i, { href: e.target.value })} error={errors[`${field}.${i}.href`]} />
      <div className="flex flex-wrap gap-2">
        <Move label={row.label || "लिंक"} index={i} length={rows.length} onMove={(to) => set(move(rows, i, to))} />
        <Button type="button" variant="text" aria-label={`${row.label || "लिंक"} हटाएँ`} onClick={() => set(rows.filter((_, n) => n !== i))}>हटाएँ</Button>
      </div>
    </div>)}
    {errors[field] && <p role="alert" className="text-newspaper-red">{errors[field]}</p>}
    <Button type="button" variant="secondary" onClick={() => set([...rows, { label: "", href: "" }])}>लिंक जोड़ें</Button>
  </div>;
}

function Blocks({ blocks, set, errors }: { blocks: HomeBlock[]; set: (rows: HomeBlock[]) => void; errors: Record<string, string> }) {
  const listId = useId();
  const [pins, setPins] = useState<Record<number, string>>({});
  const { data: options } = useDesk<{ collections: { slug: string; label: string; type: string; hidden: boolean }[] }>(`${siteDesk}/options`);
  const change = (index: number, patch: Partial<HomeBlock>) => set(blocks.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <div className="space-y-3">
    {blocks.map((block, i) => {
      const field = `blocks.${i}`;
      return <fieldset key={i} id={`${listId}-${i}`} className="space-y-3 border border-border p-3">
        <legend className="px-1 font-bold">{block.title || "खंड"}</legend>
        <div className="flex flex-wrap gap-2">
          <Move label={block.title} index={i} length={blocks.length} onMove={(to) => {
            setPins({});
            set(move(blocks, i, to));
            requestAnimationFrame(() => document.getElementById(`${listId}-${to}`)?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus());
          }} />
          <Button type="button" variant="text" aria-label={`${block.title} हटाएँ`} onClick={() => { setPins({}); set(blocks.filter((_, n) => n !== i)); }}>हटाएँ</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice label="खंड का प्रकार" value={block.type} options={labels} onChange={(e) => {
            const type = e.target.value as HomeBlock["type"];
            change(i, { type, title: blockLabels[type], feed: type === "topic" ? "communities" : null, collectionSlug: null });
          }} />
          <Line label="शीर्षक" value={block.title} required onChange={(e) => change(i, { title: e.target.value })} error={errors[`${field}.title`]} />
          <Line label="चुनी गई खबरों के क्रमांक" value={pins[i] ?? block.pinnedIds.join(", ")}
            error={Object.keys(errors).some((key) => key.startsWith(`${field}.pinnedIds`)) ? "खबरों के सही क्रमांक लिखें।" : undefined}
            onChange={(e) => { setPins({ ...pins, [i]: e.target.value }); change(i, { pinnedIds: splitIds(e.target.value) }); }} />
          <Line label="अधिकतम संख्या" type="number" min={1} max={30} required value={block.limit || ""} onChange={(e) => change(i, { limit: +e.target.value })} error={errors[`${field}.limit`]} />
          <Line label="हटने का समय (भारतीय समय)" type="datetime-local" value={localInput(block.expiresAt)} onChange={(e) => change(i, { expiresAt: ist(e.target.value) })} />
          <Choice label="खंड खाली हो तो" value={block.fallback} onChange={(e) => change(i, { fallback: e.target.value as HomeBlock["fallback"] })}
            options={[{ value: "latest", label: "मौजूदा विकल्प दिखाएँ" }, { value: "hide", label: "खंड छिपाएँ" }]} />
          {block.type === "topic" && <Choice label="खबरों का स्रोत" value={block.collectionSlug ?? block.feed ?? "communities"}
            options={[{ value: "communities", label: "सभी समाज" }, { value: "regions", label: "सभी इलाके" },
              ...(block.collectionSlug && !options?.collections.some((row) => row.slug === block.collectionSlug) ? [{ value: block.collectionSlug, label: block.collectionSlug }] : []),
              ...(options?.collections ?? []).filter((row) => row.type !== "GALLERY").map((row) => ({ value: row.slug, label: row.label }))]}
            onChange={(e) => {
              const value = e.target.value;
              change(i, value === "communities" || value === "regions" ? { feed: value, collectionSlug: null } : { feed: null, collectionSlug: value });
            }} />}
        </div>
        <Checkbox label="खंड छिपाएँ" checked={block.hidden} onCheckedChange={(value) => change(i, { hidden: value === true })} />
      </fieldset>;
    })}
    <Button type="button" variant="secondary" disabled={blocks.length >= 30} onClick={() => set([...blocks, newBlock()])}>खंड जोड़ें</Button>
  </div>;
}

export function DocumentFields({ section, value, set, errors }: { section: Section; value: Payload; set: (next: Payload) => void; errors: Record<string, string> }) {
  const patch = (next: Payload) => set({ ...value, ...next });
  const seo = section === "page" ? value.seo : value;
  const patchSeo = (next: Partial<Seo>) => section === "page" ? patch({ seo: { ...value.seo!, ...next } }) : patch(next);
  const error = (key: string) => errors[section === "page" ? `seo.${key}` : key];
  return <div className="space-y-4">
    {section === "home" && <Blocks blocks={value.blocks ?? []} set={(blocks) => patch({ blocks })} errors={errors} />}
    {(section === "menus" || section === "footer") && <>
      {section === "footer" && <Paragraph label="परिचय" value={value.description ?? ""} onChange={(e) => patch({ description: e.target.value })} error={errors.description} />}
      {(value.groups ?? []).map((group, index, groups) => {
        const change = (next: NavGroup) => patch({ groups: groups.map((g, i) => index === i ? next : g) });
        return <fieldset key={index} className="space-y-3 border border-border p-3">
          <legend className="px-1 font-bold">{group.label || "नया समूह"}</legend>
          <Line label="समूह का नाम" value={group.label} required onChange={(e) => change({ ...group, label: e.target.value })} error={errors[`groups.${index}.label`]} />
          {section === "menus" && <Checkbox label="केवल पूरे मेन्यू में दिखाएँ" checked={group.fullOnly ?? false} onCheckedChange={(checked) => change({ ...group, fullOnly: checked === true })} />}
          <Links rows={group.items} set={(items) => change({ ...group, items })} field={`groups.${index}.items`} errors={errors} />
          <div className="flex flex-wrap gap-2">
            <Move label={group.label || "समूह"} index={index} length={groups.length} onMove={(to) => patch({ groups: move(groups, index, to) })} />
            <Button type="button" variant="text" onClick={() => patch({ groups: groups.filter((_, i) => i !== index) })}>समूह हटाएँ</Button>
          </div>
        </fieldset>;
      })}
      {errors.groups && <p role="alert" className="text-newspaper-red">समूहों के नाम अलग रखें।</p>}
      <Button type="button" variant="secondary" onClick={() => patch({ groups: [...(value.groups ?? []), { label: "", items: [] }] })}>समूह जोड़ें</Button>
    </>}
    {section === "social" && <Links rows={value.links ?? []} set={(links) => patch({ links })} field="links" errors={errors} />}
    {section === "notice" && <>
      <Paragraph label="सूचना" value={value.text ?? ""} maxLength={500} onChange={(e) => patch({ text: e.target.value })} error={errors.text} />
      <Line label="शुरू होने का समय (भारतीय समय)" type="datetime-local" value={localInput(value.start ?? null)} onChange={(e) => patch({ start: ist(e.target.value) })} error={errors.start} />
      <Line label="हटने का समय (भारतीय समय)" type="datetime-local" value={localInput(value.end ?? null)} onChange={(e) => patch({ end: ist(e.target.value) })} error={errors.end} />
    </>}
    {(section === "page" || section === "publication") && <>
      <Line label="शीर्षक" value={value.title ?? ""} required onChange={(e) => patch({ title: e.target.value })} error={errors.title} />
      {section === "publication" && <Paragraph label="परिचय" value={value.description ?? ""} onChange={(e) => patch({ description: e.target.value })} error={errors.description} />}
      <RichText label="पाठ" value={(section === "page" ? value.body : value.details) ?? ""}
        onChange={(html) => patch(section === "page" ? { body: html } : { details: html })} />
    </>}
    {(section === "seo" || section === "page") && <>
      <Line label="खोज में शीर्षक" value={seo?.title ?? ""} onChange={(e) => patchSeo({ title: e.target.value })} error={error("title")} />
      <Paragraph label="खोज में विवरण" value={seo?.description ?? ""} onChange={(e) => patchSeo({ description: e.target.value })} error={error("description")} />
      <Paragraph label="साझा करने का संदेश" value={seo?.shareText ?? ""} onChange={(e) => patchSeo({ shareText: e.target.value })} error={error("shareText")} />
      <AssetPicker label="साझा करने की तस्वीर" value={seo?.picture ?? null} onChange={(picture) => patchSeo({ picture })} error={error("picture")} />
    </>}
  </div>;
}
