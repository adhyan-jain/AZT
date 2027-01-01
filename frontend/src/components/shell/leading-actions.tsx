import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { issueLinks } from "@/lib/nav";

/** The two paper buttons. `detail` names the issue the first one opens. */
export default function LeadingActions({ href = issueLinks.current.href, detail }: { href?: string; detail?: string }) {
  return (
    <div className="grid border-b-2 border-charcoal md:grid-cols-[3fr_2fr]">
      <Link href={href} className="flex min-h-20 items-center justify-between gap-4 bg-newspaper-red px-4 py-3 text-white hover:bg-newspaper-red-dark md:min-h-26 md:px-6">
        <span>
          <span className="block font-heading text-section md:text-[1.75rem] md:leading-[1.45]">{issueLinks.current.label}</span>
          {detail && <span className="block font-medium">{detail}</span>}
        </span>
        <ArrowRight aria-hidden className="size-7 shrink-0" />
      </Link>
      <Link href={issueLinks.archive.href} className="flex min-h-20 items-center justify-between gap-4 bg-paper px-4 py-3 hover:bg-cream-dark md:px-6">
        <span>
          <span className="block font-heading text-section">{issueLinks.archive.label}</span>
          <span className="block font-medium">Pick a month to open any issue</span>
        </span>
        <ArrowRight aria-hidden className="size-7 shrink-0" />
      </Link>
    </div>
  );
}
