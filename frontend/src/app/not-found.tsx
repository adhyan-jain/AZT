import Link from "next/link";
import { EmptyState } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="page-wrap py-8">
      <EmptyState as="h1" title="पेज नहीं मिला">
        <Link href="/" className={buttonClass()}>मुखपृष्ठ पर लौटें</Link>
      </EmptyState>
    </main>
  );
}
