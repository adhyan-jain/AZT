const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export async function fetchEditions() {
  const res = await fetch(`${API_BASE}/editions`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch editions");
  return res.json();
}

export async function fetchEdition(slug: string) {
  const res = await fetch(`${API_BASE}/editions/${slug}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch edition");
  return res.json();
}

export async function fetchArticles(params?: { editionId?: string; regionId?: string; communityId?: string; featured?: boolean }) {
  const searchParams = new URLSearchParams();
  if (params?.editionId) searchParams.set("editionId", params.editionId);
  if (params?.regionId) searchParams.set("regionId", params.regionId);
  if (params?.communityId) searchParams.set("communityId", params.communityId);
  if (params?.featured) searchParams.set("featured", "true");
  const res = await fetch(`${API_BASE}/articles?${searchParams.toString()}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch articles");
  return res.json();
}

export async function fetchArticle(slug: string) {
  const res = await fetch(`${API_BASE}/articles/${slug}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch article");
  return res.json();
}

export async function fetchRegions() {
  const res = await fetch(`${API_BASE}/regions`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error("Failed to fetch regions");
  return res.json();
}

export async function fetchCommunities() {
  const res = await fetch(`${API_BASE}/communities`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error("Failed to fetch communities");
  return res.json();
}

export function getImageUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}

export function getPdfUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}
