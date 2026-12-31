export const subjectKinds = {
  PERSON: { label: "People", path: "people" },
  ORGANISATION: { label: "Organisations", path: "organisations" },
  PLACE: { label: "Places", path: "places" },
  TOPIC: { label: "Topics", path: "topics" },
  COMMUNITY: { label: "Communities", path: "communities" },
} as const;

export type SubjectKind = keyof typeof subjectKinds;
export type SubjectOption = { id: number; kind: SubjectKind; name: string; slug: string; path?: string };
export const subjectHref = (item: Pick<SubjectOption, "kind" | "slug">) => `/subjects/${subjectKinds[item.kind].path}/${encodeURIComponent(item.slug)}`;
export const janakpuriSearch = "/search?place=janakpuri";
