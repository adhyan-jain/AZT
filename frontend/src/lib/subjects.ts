export const subjectKinds = {
  PERSON: { label: "लोग", path: "people" },
  ORGANISATION: { label: "संस्थाएँ", path: "organisations" },
  PLACE: { label: "जगहें", path: "places" },
  TOPIC: { label: "विषय", path: "topics" },
  COMMUNITY: { label: "समाज", path: "communities" },
} as const;

export type SubjectKind = keyof typeof subjectKinds;
export type SubjectOption = { id: number; kind: SubjectKind; name: string; slug: string; path?: string };
export const subjectHref = (item: SubjectOption) => `/subjects/${subjectKinds[item.kind].path}/${encodeURIComponent(item.slug)}`;
export const janakpuriSearch = "/search?place=janakpuri";
