"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { controlClass, Field, Input } from "@/components/ui/fields";
import { fetchSearch, fetchSubjects } from "@/lib/api";
import type { SubjectKind } from "@/lib/subjects";
import type { SearchResult } from "@/types/api";

export type Query = Partial<Record<"q" | "type" | "from" | "to" | "category" | "community" | "region" | "place" | "person" | "organisation" | "month" | "year" | "sort" | "cursor", string>>;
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

function NameFilter({ name, label, kind, value, options }: {
  name: string; label: string; kind: SubjectKind; value?: string; options: Option[];
}) {
  const [input, setInput] = useState(value ?? "");
  const [additional, setAdditional] = useState<Option[]>([]);
  const list = useId();
  useEffect(() => {
    if (!input.trim() || options.some((item) => item.slug === input)) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetchSubjects(new URLSearchParams({ kind, q: input.trim() }).toString()).then(
        ({ data }: { data: Option[] }) => { if (active) setAdditional(data); },
        () => {},
      );
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [input, kind, options]);
  const suggestions = new Map([...options, ...additional].map((item) => [item.slug, item]));
  return <Field label={label}>{(p) => <>
    <Input {...p} name={name} list={list} maxLength={150} value={input} onChange={(event) => setInput(event.target.value)} />
    <datalist id={list}>{[...suggestions.values()].map((item) => <option value={item.slug} key={item.slug}>{item.name}</option>)}</datalist>
  </>}</Field>;
}

/** A plain GET form, so the filters live in the URL. */
export default function SearchForm({ query, categories, communities, regions, people, organisations }: {
  query: Query; categories: Option[]; communities: Option[]; regions: Option[]; people: Option[]; organisations: Option[];
}) {
  const [q, setQ] = useState(query.q ?? "");
  const [suggestions, setSuggestions] = useState<{ q: string; titles: string[] }>();
  const list = useId();
  useEffect(() => {
    const input = q.trim();
    if (input.length < 2 || input === query.q) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ ...query, q: input });
      params.delete("cursor");
      fetchSearch(params.toString()).then(
        (result: { data: SearchResult[] }) => {
          if (active) setSuggestions({ q, titles: [...new Set(result.data.map((item) => item.title))].slice(0, 6) });
        },
        () => {},
      );
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [q, query]);
  const choices = (all: string, list: Option[]): [string, string][] => [["", all], ...list.map((o): [string, string] => [o.slug, o.name])];
  const janakpuri = new URLSearchParams({ ...query, q, place: "janakpuri" });
  janakpuri.delete("region");
  janakpuri.delete("cursor");

  return (
    <form action="/search" className="public-filter my-4 flex flex-col gap-3 border-y border-border-dark py-4" role="search">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <Field label="Keyword">{(p) => <Input {...p} type="search" name="q" value={q} onChange={(event) => setQ(event.target.value)} maxLength={200} list={list} />}</Field>
        </div>
        <Button type="submit">Search</Button>
        <datalist id={list}>{suggestions?.q === q && suggestions.titles.map((title) => <option key={title} value={title} />)}</datalist>
      </div>
      <nav className="public-pills" aria-label="Result type">
        {[["", "All"], ...Object.entries(kinds)].map(([type, label]) => {
          const params = new URLSearchParams({ ...query, q, type });
          params.delete("cursor");
          return <Link key={type} href={`/search?${params}`} aria-current={(query.type ?? "") === type ? "page" : undefined}
            className={buttonClass((query.type ?? "") === type ? "primary" : "secondary")}>{label}</Link>;
        })}
      </nav>
      <input type="hidden" name="type" value={query.type ?? ""} />
      <details open={Object.keys(query).some((k) => k !== "q" && k !== "cursor" && k !== "type")}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">More filters</summary>
        <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Year">{(p) => <Input {...p} type="text" inputMode="numeric" pattern="[0-9]{4}" name="year" defaultValue={query.year} maxLength={4} />}</Field>
          <Field label="Month">{(p) => <Input {...p} type="month" name="month" defaultValue={query.month} />}</Field>
          <Field label="From">{(p) => <Input {...p} type="date" name="from" defaultValue={query.from} />}</Field>
          <Field label="To">{(p) => <Input {...p} type="date" name="to" defaultValue={query.to} />}</Field>
          <Pick name="sort" label="Sort by" value={query.sort} choices={[["", "Most relevant"], ["latest", "Latest"]]} />
          <NameFilter name="community" label="Community" kind="COMMUNITY" value={query.community} options={communities} />
          <NameFilter name="place" label="Place" kind="PLACE" value={query.place ?? query.region} options={regions} />
          <NameFilter name="person" label="Person" kind="PERSON" value={query.person} options={people} />
          <NameFilter name="organisation" label="Organisation" kind="ORGANISATION" value={query.organisation} options={organisations} />
          <Link href={`/search?${janakpuri}`} className={buttonClass("secondary", "self-end")}>Janakpuri</Link>
          <Link href="/subjects" className={buttonClass("secondary", "self-end")}>Browse names</Link>
          <Pick name="category" label="Topic" value={query.category} choices={choices("All topics", categories)} />
        </div>
      </details>
    </form>
  );
}
