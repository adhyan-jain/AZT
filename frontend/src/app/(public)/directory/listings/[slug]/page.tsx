import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import Highlight from "@/components/azt/highlight";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { errorStatus, fetchListing } from "@/lib/api";
import { listingFields, listingKinds, type PublicListing } from "@/lib/directory";
import { publicMetadata } from "@/lib/public-metadata";
import { readHighlights } from "@/lib/search-highlight";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  try {
    const { data } = await fetchListing((await params).slug) as { data: PublicListing };
    return publicMetadata(`/directory/listings/${encodeURIComponent(data.slug)}`, data.fields.NAME, data.fields.DESCRIPTION, data.photo?.url);
  } catch (error) {
    unstable_rethrow(error);
    return { title: "Directory", robots: { index: false } };
  }
}

export default async function ListingPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ highlight?: string }>;
}) {
  const { slug } = await params;
  const terms = readHighlights((await searchParams).highlight);
  let item: PublicListing;
  try {
    item = (await fetchListing(slug)).data;
  } catch (error) {
    unstable_rethrow(error);
    if (errorStatus(error) === 404) notFound();
    return <div className="page-wrap public-page"><LoadError message="Could not load this listing." /></div>;
  }
  return <div className="page-wrap public-page space-y-4">
    <Link href="/directory?tab=listings" className={buttonClass("secondary")}>Back to directory</Link>
    <h1 className="font-heading text-headline-lead"><Highlight text={item.fields.NAME ?? ""} terms={terms} /></h1>
    <p>{listingKinds[item.kind]}</p>
    {/* eslint-disable-next-line @next/next/no-img-element -- API checks current consent and image rights */}
    {item.photo && <img src={item.photo.url} alt={item.photo.alt} className="max-h-72 max-w-full object-contain" />}
    <dl className="space-y-3">
      {(["DESCRIPTION", "COMMUNITY", "LOCALITY", "WEBSITE"] as const).map((key) => {
        const value = item.fields[key];
        return value && <div key={key}>
          <dt className="font-semibold">{listingFields[key]}</dt>
          <dd className="whitespace-pre-wrap break-words">
            {key === "WEBSITE" ? <a href={value} rel="noreferrer" className={buttonClass("link")}>Open website</a> : <Highlight text={value} terms={terms} />}
          </dd>
        </div>;
      })}
    </dl>
    <Link href={`/contact?kind=listing&reference=${encodeURIComponent(item.slug)}`} className={buttonClass("secondary")}>Suggest an update to this listing</Link>
  </div>;
}
