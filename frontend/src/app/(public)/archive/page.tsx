import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb } from "@/components/azt/heading";
import IssueCover from "@/components/azt/issue-cover";
import { EmptyState } from "@/components/azt/messages";
import { LoadError } from "@/components/azt/retry";
import { buttonClass } from "@/components/ui/button";
import { loadEditions } from "@/lib/content";
import { currentIssue, formatDate } from "@/lib/issues";
import { issueLinks } from "@/lib/nav";
import type { Edition } from "@/types";
import YearTabs from "./YearTabs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "पुराने समाचार पत्र",
  description: "ऑल जोन टाइम्स के पुराने मासिक अंक।",
  alternates: { canonical: "/archive" },
};

export default async function ArchivePage() {
  const editions = await loadEditions();
  const newest = editions && currentIssue(editions)?.edition.id;

  const byYear = new Map<string, Edition[]>();
  [...(editions ?? [])]
    .sort((a, b) => +new Date(b.startDate) - +new Date(a.startDate))
    .forEach((e) => {
      const year = e.startDate ? formatDate(e.startDate, { year: "numeric" }) : "अन्य";
      byYear.set(year, [...(byYear.get(year) ?? []), e]);
    });

  return (
    <div className="page-wrap py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "पुराने समाचार पत्र" }]} />
      <h1 className="font-heading text-headline-lead">पुराने समाचार पत्र</h1>
      <p className="mb-4 text-charcoal-light">हर अंक 13 तारीख से अगले महीने की 12 तारीख तक का होता है।</p>

      {!editions ? (
        <LoadError message="अंकों की सूची लोड नहीं हो सकी। अंक हटाए नहीं गए हैं।" />
      ) : byYear.size === 0 ? (
        <EmptyState title="अभी कोई पुराना अंक नहीं" text="छपे हुए अंक यहाँ महीने के हिसाब से जोड़े जाएँगे।">
          <Link href={issueLinks.current.href} className={buttonClass()}>
            {issueLinks.current.label}
          </Link>
        </EmptyState>
      ) : (
        <YearTabs
          years={[...byYear].map(([year, list]) => ({
            year,
            content: (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
                {list.map((e) => (
                  <li key={e.id}>
                    <IssueCover edition={e} badge={e.id === newest ? "नवीनतम" : undefined} caption />
                  </li>
                ))}
              </ul>
            ),
          }))}
        />
      )}
    </div>
  );
}
