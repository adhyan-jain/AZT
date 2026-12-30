import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/azt/messages";
import MfaClient from "./MfaClient";

export const metadata: Metadata = { title: "दो-चरणीय सत्यापन", robots: { index: false, follow: false } };

export default function MfaPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 border-b-2 border-charcoal pb-2 font-heading text-headline-story">दो-चरणीय सत्यापन</h1>
      <Suspense fallback={<LoadingState />}>
        <MfaClient />
      </Suspense>
    </div>
  );
}
