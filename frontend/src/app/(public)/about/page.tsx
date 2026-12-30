import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";
import { contact, issueLinks, site } from "@/lib/nav";

export const metadata: Metadata = { title: "हमारे बारे में", alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <div className="page-wrap max-w-3xl py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "हमारे बारे में" }]} />
      <h1 className="font-heading text-headline-lead">हमारे बारे में</h1>
      <p className="my-4 text-deck">
        {site.name}: {site.description}।
      </p>
      <EmptyState title="विस्तृत परिचय अभी जोड़ा जाना है" text="संपादक और टीम का परिचय अख़बार से पुष्टि होने के बाद यहाँ दिखेगा।">
        <Link href={issueLinks.current.href} className={buttonClass("primary")}>
          {issueLinks.current.label}
        </Link>
        <Link href={contact.href} className={buttonClass("secondary")}>
          {contact.label}
        </Link>
      </EmptyState>
    </div>
  );
}
