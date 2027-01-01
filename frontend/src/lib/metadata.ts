import { site } from "./nav";

export const canonicalUrl = (path: string) => new URL(path, site.url).href;
export const storyPath = (slug: string) => `/articles/${encodeURIComponent(slug)}`;
export const issuePath = (slug: string) => `/digital-paper/${encodeURIComponent(slug)}`;

export const jsonLdText = (data: Record<string, unknown>) => JSON.stringify(data).replace(/</g, "\\u003c");
