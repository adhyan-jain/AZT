import type { Metadata } from "next";
import RecoverForm from "./RecoverForm";

export const metadata: Metadata = { title: "Password Recovery", robots: { index: false, follow: false } };

export default function RecoveryPage() {
  return <main className="mx-auto max-w-md px-4 py-8">
    <h1 className="mb-6 border-b-2 border-charcoal pb-2 font-heading text-headline-story">Password Recovery</h1>
    <RecoverForm />
  </main>;
}
