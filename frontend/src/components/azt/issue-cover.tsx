import Link from "next/link";
import { getImageUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { coverUrl, hasDigitalCopy, issueRange } from "@/lib/issues";
import { site } from "@/lib/nav";
import type { Edition } from "@/types";

/** A front page. `badge` adds the red header ("वर्तमान माह", "नवीनतम" ...). */
export default function IssueCover({
  edition,
  badge,
  caption = false,
  className,
  name = site.name,
}: {
  edition: Edition;
  badge?: string;
  caption?: boolean;
  className?: string;
  name?: string;
}) {
  const range = issueRange(edition);
  const available = hasDigitalCopy(edition);
  const cover = coverUrl(edition);
  const face = (
    <span className={cn("block border bg-paper", badge ? "border-2 border-newspaper-red" : "border-border-dark", !available && "bg-cream-dark")}>
      {badge && <span className="block bg-newspaper-red px-2 py-1 text-center text-meta font-bold text-white">{badge}</span>}
      {cover ? (
        <picture>
          {edition.coverThumb && <source media="(max-width: 639px) and (max-resolution: 1dppx)" srcSet={edition.coverThumb} />}
          <img src={getImageUrl(cover)} alt="" width={424} height={576} loading="lazy" className="aspect-[212/288] w-full object-cover" />
        </picture>
      ) : (
        <span className="flex aspect-[212/288] flex-col items-center justify-center gap-2 p-3 text-center">
          <span className="font-heading text-section text-newspaper-red">{name}</span>
          <span className="text-meta">{range}</span>
          {!available && <span className="text-meta text-muted">Digital copy not available</span>}
        </span>
      )}
    </span>
  );
  const text = caption && (
    <span className="mt-2 block">
      <span className="block font-heading text-headline-list">{range}</span>
      <span className="block text-meta text-muted">{available ? edition.title : "Digital copy not available"}</span>
    </span>
  );

  return available ? (
    <Link href={`/digital-paper/${edition.slug}`} className={cn("group block", className)} aria-label={`Open ${range} issue`}>
      {face}
      {text}
    </Link>
  ) : (
    <div className={className}>
      {face}
      {text}
    </div>
  );
}
