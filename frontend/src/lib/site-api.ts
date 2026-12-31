import { cache } from "react";
import { unstable_rethrow } from "next/navigation";
import { ApiError, errorStatus } from "./api";
import type { SiteContent, StaticPage } from "./site-content";

export const pathPart = (value: string) => encodeURIComponent(decodeURIComponent(value));

export async function readSite<T>(path = ""): Promise<T> {
  const base = typeof window === "undefined" ? process.env.BACKEND_URL || "http://localhost:4000" : "";
  const response = await fetch(`${base}/api/site${path}`, { cache: "no-store" });
  if (!response.ok) throw new ApiError("सामग्री लोड नहीं हो सकी।", response.status);
  return (await response.json()).data;
}

export const loadSite = cache(async () => {
  try {
    return await readSite<SiteContent>();
  } catch (error) {
    unstable_rethrow(error);
    return {};
  }
});

export async function loadSitePage(slug: string) {
  try {
    return await readSite<StaticPage>(`/pages/${pathPart(slug)}`);
  } catch (error) {
    unstable_rethrow(error);
    return errorStatus(error) === 404 ? undefined : null;
  }
}

export async function loadSiteList<T>(path: string) {
  try {
    return await readSite<T[]>(path);
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
