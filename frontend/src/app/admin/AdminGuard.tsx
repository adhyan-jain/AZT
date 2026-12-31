"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { EmptyState, LoadingState, NoAccess, Notice } from "@/components/azt/messages";
import { Button, buttonClass } from "@/components/ui/button";
import { canOpenAdmin } from "@/lib/admin-access";
import { owesMfa, useAuth } from "@/lib/auth";
import { loginPath } from "@/lib/next-path";

export default function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, mfa, loading, access, refresh, expired } = useAuth();
  const [checking, setChecking] = useState(false);
  const prompt = useRef<HTMLHeadingElement>(null);
  const path = usePathname();
  const owed = owesMfa(mfa);
  const allowed = !!user && canOpenAdmin(path, user.role, access);
  const router = useRouter();

  useEffect(() => {
    const recheck = () => { void refresh(); };
    const timer = window.setInterval(recheck, 60_000);
    window.addEventListener("focus", recheck);
    window.addEventListener("online", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
      window.removeEventListener("online", recheck);
    };
  }, [refresh]);

  useEffect(() => {
    if (loading || expired) return;
    const next = path + window.location.search;
    if (!user) router.replace(loginPath("/login", next));
    else if (owed) router.replace(loginPath("/login/mfa", next));
  }, [expired, loading, user, owed, path, router]);

  const locked = expired;
  useEffect(() => {
    if (locked) prompt.current?.focus();
  }, [locked]);

  if (loading || !user || (owed && !locked)) {
    return <main className="page-wrap py-8"><LoadingState /></main>;
  }
  if (!allowed && !locked) {
    const home = <Link href="/" className={buttonClass()}>मुखपृष्ठ पर लौटें</Link>;
    return (
      <main className="page-wrap py-8">
        {access.staff
          ? <NoAccess text="अनुमति के लिए व्यवस्थापक से कहें।">{home}</NoAccess>
          : <EmptyState as="h1" title="पेज नहीं मिला">{home}</EmptyState>}
      </main>
    );
  }
  return <>
    {locked && <main className="page-wrap max-w-lg py-8">
      <h1 ref={prompt} tabIndex={-1} className="font-heading text-section">Sign In Again</h1>
      <Notice tone="warning">जारी रखने के लिए इसी खाते से साइन इन करें। आपका लिखा इस टैब में है।</Notice>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={owed ? "/login/mfa" : "/login"} target="_blank" rel="noopener noreferrer" className={buttonClass()}>
          नए टैब में साइन इन करें
        </a>
        <Button variant="secondary" busy={checking} onClick={() => {
          setChecking(true);
          void refresh().finally(() => setChecking(false));
        }}>दोबारा कोशिश करें</Button>
      </div>
    </main>}
    <div key={user.id} hidden={locked}>{children}</div>
  </>;
}
