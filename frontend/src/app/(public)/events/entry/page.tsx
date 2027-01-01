import type { Metadata } from "next";
import { Breadcrumb } from "@/components/azt/heading";
import EntryClient from "./receipt";

export const metadata: Metadata = { title: "My Registration", robots: { index: false, follow: false } };

export default function EntryPage() {
  return (
    <div className="page-wrap public-page space-y-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Events", href: "/events" }, { label: "My Registration" }]} />
      <h1 className="border-b-2 border-charcoal pb-2 font-heading text-headline-story">My Registration</h1>
      <EntryClient />
    </div>
  );
}
