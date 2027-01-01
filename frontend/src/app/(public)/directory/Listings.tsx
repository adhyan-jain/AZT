import Link from "next/link";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { fetchListings } from "@/lib/api";
import { listingKinds, type PublicListing } from "@/lib/directory";

export default async function Listings({ q, page }: { q: string; page: number }) {
  const found: { data: PublicListing[]; hasMore: boolean } | null = await fetchListings(new URLSearchParams({ q, page: String(page) }).toString()).catch(() => null);
  const pageHref = (next: number) => `/directory?${new URLSearchParams({ tab: "listings", q, page: String(next) })}`;
  return <>
    <form action="/directory" className="public-filter my-4 flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="listings" />
      <label className="flex max-w-full flex-col gap-1">Name or locality<input className={controlClass} type="search" name="q" defaultValue={q} maxLength={150} /></label>
      <button className={buttonClass()} type="submit">Search</button>
    </form>
    {!found ? <LoadError message="Could not load listings." /> : !found.data.length ? <EmptyState title="No listings found" /> :
      <ul className="divide-y divide-border">{found.data.map((item) => <li key={item.slug} className="py-2">
        <Link className={buttonClass("link")} href={`/directory/listings/${encodeURIComponent(item.slug)}`}>{item.fields.NAME}</Link>
        <p>{[listingKinds[item.kind], item.fields.LOCALITY].filter(Boolean).join(", ")}</p>
      </li>)}</ul>}
    <div className="mt-4 flex flex-wrap gap-2">
      {page > 1 && <Link className={buttonClass("secondary")} href={pageHref(page - 1)}>Previous page</Link>}
      {found?.hasMore && <Link className={buttonClass("secondary")} href={pageHref(page + 1)}>More listings</Link>}
    </div>
  </>;
}
