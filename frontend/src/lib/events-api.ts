import { ApiError } from "@/lib/api";
import type { EventListItem, FieldErrors, List, PublicEvent, Taxon } from "@/lib/events";

async function read<T>(path: string): Promise<T> {
  const root = process.env.BACKEND_URL || "http://localhost:4000";
  const res = await fetch(`${root}/api${path}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError("जानकारी नहीं खुल सकी", res.status);
  return res.json() as Promise<T>;
}

export const publicEvents = (params: URLSearchParams) => read<List<EventListItem>>(`/events?${params}`);
export const publicEvent = (slug: string) => read<{ data: PublicEvent }>(`/events/${encodeURIComponent(slug)}`);
export const eventTaxonomy = (type: "communities" | "regions") => read<{ data: Taxon[] }>(`/${type}`);

export function eventFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return {};
  return Object.fromEntries(error.details
    .filter((item: { path?: string }) => item.path)
    .map(({ path, message }: { path: string; message: string }) =>
      [path.split(".")[0], /[\u0900-\u097f]/.test(message) ? message : "यह जानकारी जाँचें"]));
}
