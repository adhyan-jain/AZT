"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { site } from "@/lib/nav";

export default function UtilityBar({ compact, onNavigate }: { compact?: boolean; onNavigate?: () => void } = {}) {
  const { user, access, logout } = useAuth();
  const link = "inline-flex min-h-11 items-center underline underline-offset-4";
  if (compact) return (
    <div className="flex flex-wrap items-start gap-x-4">
      {access.staff && <Link href="/admin" prefetch={false} onClick={onNavigate} className={link}>Editor Desk</Link>}
      {user && <button type="button" onClick={logout} className={link} lang="hi">लॉग आउट करें</button>}
    </div>
  );
  return (
    <div className="border-b border-border text-meta font-medium text-muted">
      <div className="page-wrap flex min-h-8 flex-wrap items-center justify-center gap-x-6 md:justify-between">
        <span>{site.city}</span>
        <span className="hidden md:inline">{site.tagline}</span>
        <span className="flex items-center gap-4">
          <span className="hidden md:inline">{site.frequency}</span>
          {access.staff && (
            <Link href="/admin" prefetch={false} className={link}>
              Editor Desk
            </Link>
          )}
          {user && (
            <button type="button" onClick={logout} className={link}>
              Log out
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
