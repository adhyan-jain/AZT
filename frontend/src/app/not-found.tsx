import Link from "next/link";
import { EmptyState } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="page-wrap py-8">
      <EmptyState as="h1" title="Page not found">
        <Link href="/" className={buttonClass()}>Go to Home</Link>
      </EmptyState>
    </main>
  );
}
