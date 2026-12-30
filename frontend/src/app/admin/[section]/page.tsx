import { notFound } from "next/navigation";
import { EmptyState } from "@/components/azt/messages";
import { PageHeader } from "@/components/admin/page-parts";

/** Sidebar destinations that have no screen yet. */
const pending: Record<string, string> = {
  media: "मीडिया",
  checks: "पन्नों की जाँच",
  changes: "बदलाव",
  restore: "वापस पाएँ",
};

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(pending).map((section) => ({ section }));

export default async function PendingSection({ params }: { params: Promise<{ section: string }> }) {
  const title = pending[(await params).section];
  if (!title) notFound();
  return (
    <>
      <PageHeader title={title} />
      <EmptyState title="यह सुविधा अभी तैयार नहीं है" text="इसके बनने पर आपका काम यहाँ दिखेगा।" />
    </>
  );
}
