import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
import InviteClient from "./InviteClient";

export const metadata: Metadata = { title: "Invitation", robots: { index: false, follow: false } };

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 border-b-2 border-charcoal pb-2 font-heading text-headline-story">Invitation</h1>
      <InviteClient next={safeNext(typeof next === "string" ? next : null)} />
    </div>
  );
}
