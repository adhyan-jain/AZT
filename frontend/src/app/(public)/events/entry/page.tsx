import type { Metadata } from "next";
import { Breadcrumb } from "@/components/azt/heading";
import EntryClient from "./receipt";

export const metadata: Metadata = { title: "अपना पंजीकरण", robots: { index: false, follow: false } };

export default function EntryPage() {
  return (
    <div className="page-wrap space-y-4 py-4">
      <Breadcrumb items={[{ label: "मुखपृष्ठ", href: "/" }, { label: "कार्यक्रम", href: "/events" }, { label: "अपना पंजीकरण" }]} />
      <h1 className="border-b-2 border-charcoal pb-2 font-heading text-headline-story">अपना पंजीकरण</h1>
      <EntryClient />
    </div>
  );
}
