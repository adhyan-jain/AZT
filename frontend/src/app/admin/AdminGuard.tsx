"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { EmptyState, LoadingState, NoAccess } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";
import { canOpenAdmin } from "@/lib/admin-access";
import { owesMfa, useAuth } from "@/lib/auth";
import { loginPath } from "@/lib/next-path";

export default function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, mfa, loading, access, refresh } = useAuth();
  const path = usePathname();
  const owed = owesMfa(mfa);
  const allowed = !!user && canOpenAdmin(path, user.role, access);
  const router = useRouter();

  useEffect(() => {
    const recheck = () => { void refresh(); };
    const timer = window.setInterval(recheck, 60_000);
    window.addEventListener("focus", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
    };
  }, [refresh]);

  useEffect(() => {
    if (loading) return;
    const next = path + window.location.search;
    if (!user) router.replace(loginPath("/login", next));
    else if (owed) router.replace(loginPath("/login/mfa", next));
  }, [loading, user, owed, path, router]);

  if (loading || !user || owed) {
    return <main className="page-wrap py-8"><LoadingState /></main>;
  }
  if (!allowed) {
    const home = <Link href="/" className={buttonClass()}>मुखपृष्ठ पर लौटें</Link>;
    return (
      <main className="page-wrap py-8">
        {access.staff
          ? <NoAccess text="अनुमति के लिए व्यवस्थापक से कहें।">{home}</NoAccess>
          : <EmptyState as="h1" title="पेज नहीं मिला">{home}</EmptyState>}
      </main>
    );
  }
  return <>{children}</>;
}
