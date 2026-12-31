import { permanentRedirect } from "next/navigation";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function EpaperRedirectPage({ params, searchParams }: Props) {
  const [{ slug }, values] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    for (const item of typeof value === "string" ? [value] : value ?? []) query.append(key, item);
  }
  permanentRedirect(`/digital-paper/${slug}${query.size ? `?${query}` : ""}`);
}
