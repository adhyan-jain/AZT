"use client";

import { Button } from "@/components/ui/button";
import { controlClass, Field, Input } from "@/components/ui/fields";

export type Query = Partial<Record<"q" | "type" | "from" | "to" | "category" | "community" | "region" | "sort" | "cursor", string>>;
export type Option = { id: string | number; name: string; slug: string };

import { kinds } from "./kinds";

function Pick({ name, label, value, choices }: { name: string; label: string; value?: string; choices: [string, string][] }) {
  return (
    <Field label={label}>
      {(p) => (
        <select {...p} name={name} defaultValue={value ?? ""} className={controlClass}>
          {choices.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A plain GET form, so the filters live in the URL. */
export default function SearchForm({ query, categories, communities, regions }: { query: Query; categories: Option[]; communities: Option[]; regions: Option[] }) {
  const choices = (all: string, list: Option[]): [string, string][] => [["", all], ...list.map((o): [string, string] => [o.slug, o.name])];

  return (
    <form action="/search" className="my-4 flex flex-col gap-3 border-y border-border-dark py-4">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <Field label="शब्द">{(p) => <Input {...p} type="search" name="q" defaultValue={query.q} />}</Field>
        </div>
        <Button type="submit">खोजें</Button>
      </div>
      <details open={Object.keys(query).some((k) => k !== "q" && k !== "cursor")}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">और छाँटें</summary>
        <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <Pick name="type" label="क्या" value={query.type} choices={[["", "सब कुछ"], ...Object.entries(kinds)]} />
          <Field label="कब से">{(p) => <Input {...p} type="date" name="from" defaultValue={query.from} />}</Field>
          <Field label="कब तक">{(p) => <Input {...p} type="date" name="to" defaultValue={query.to} />}</Field>
          <Pick name="sort" label="क्रम" value={query.sort} choices={[["", "सबसे मिलते-जुलते"], ["latest", "सबसे नए"]]} />
          <Pick name="community" label="समाज" value={query.community} choices={choices("सभी समाज", communities)} />
          <Pick name="region" label="इलाका" value={query.region} choices={choices("सभी इलाके", regions)} />
          <Pick name="category" label="विषय" value={query.category} choices={choices("सभी विषय", categories)} />
        </div>
      </details>
    </form>
  );
}
