import prisma from "@/utils/prisma";

/** Each word of the query with every spelling we know for it. */
export async function terms(q: string) {
  const words = [...new Set(q.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
  const found = await prisma.searchAlias.findMany({ where: { term: { in: words } } });
  const groups = await prisma.searchAlias.findMany({ where: { groupKey: { in: found.map((a) => a.groupKey) } } });
  return words.map((word) => {
    const group = found.find((a) => a.term === word)?.groupKey;
    return [...new Set([word, ...groups.filter((a) => a.groupKey === group).map((a) => a.term)])];
  });
}

/** A short plain-text window around the first hit, with the ranges to mark. */
export function snippet(body: string, words: string[][]) {
  const text = body.replace(/\s+/g, " ").trim().normalize("NFC");
  const lower = text.toLowerCase();
  const spellings = words.flat();
  const hits = spellings.map((s) => lower.indexOf(s)).filter((i) => i >= 0);
  const first = hits.length ? Math.min(...hits) : 0;
  // Cut at spaces so no Hindi syllable is split.
  const start = first > 60 ? text.indexOf(" ", first - 60) + 1 : 0;
  let end = text.length;
  if (end > start + 160) end = text.lastIndexOf(" ", start + 160) > first ? text.lastIndexOf(" ", start + 160) : start + 160;
  const cut = `${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;

  const matches: [number, number][] = [];
  const low = cut.toLowerCase();
  for (const s of spellings) {
    for (let i = low.indexOf(s); i >= 0; i = low.indexOf(s, i + s.length)) matches.push([i, i + s.length]);
  }
  return { snippet: cut, matches: matches.sort((a, b) => a[0] - b[0]) };
}
