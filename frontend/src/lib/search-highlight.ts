import { segments } from "./workflow.ts";

export function readHighlights(value: string | null | string[] | undefined) {
  if (typeof value !== "string") return [];
  return [...new Set(value.slice(0, 600).split("\n").map((term) => term.trim()).filter(Boolean))].slice(0, 32);
}

export function highlightSegments(text: string, terms: string[]) {
  if (!terms.length) return [{ text, hit: false }];
  const pattern = terms.filter(Boolean).sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  if (!pattern) return [{ text, hit: false }];
  const matches = [...text.matchAll(new RegExp(pattern, "giu"))].map(
    (match): [number, number] => [match.index, match.index + match[0].length],
  );
  return segments(text, matches);
}

export function resultHref(href: string, highlights: string[]) {
  if (!href.startsWith("/") || href.startsWith("//")) return "/search";
  const url = new URL(href, "http://local.invalid");
  if (highlights.length) url.searchParams.set("highlight", highlights.join("\n").slice(0, 600));
  return url.pathname + url.search + url.hash;
}
