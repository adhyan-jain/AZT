"use client";

import { House, ChartNoAxesColumn, Settings, ArchiveRestore, CalendarDays, KeyRound, Eye, FileUp, History, Images, Inbox, LayoutList, Menu as MenuIcon, Newspaper, PenLine, ScanSearch, Send, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import NotificationBell from "@/components/admin/notification-bell";
import { OfflineState } from "@/components/admin/page-parts";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { adminMenu, canOpenAdmin, type AdminMenuHref } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth";
import { site } from "@/lib/nav";
import { cn } from "@/lib/cn";

const items: Record<AdminMenuHref, { label: string; short?: string; icon: LucideIcon }> = {
  "/admin": { label: "Dashboard", icon: House },
  "/admin/operations": { label: "System jobs", icon: Settings },
  "/admin/feed-tokens": { label: "Feed tokens", icon: KeyRound },
  "/admin/analytics": { label: "Reader statistics", icon: ChartNoAxesColumn },
  "/admin/articles": { label: "All stories", short: "Stories", icon: LayoutList },
  "/admin/inbox": { label: "Reader messages", icon: Inbox },
  "/admin/articles/new": { label: "Add story", short: "New", icon: PenLine },
  "/admin/media": { label: "Photos and files", short: "Photos", icon: Images },
  "/admin/site": { label: "Website", icon: LayoutList },
  "/admin/pages": { label: "Pages", icon: Newspaper },
  "/admin/collections": { label: "Topics and tags", icon: LayoutList },
  "/admin/galleries": { label: "Galleries and videos", icon: Images },
  "/admin/timeline": { label: "Achievements and team", icon: Users },
  "/admin/editions/new": { label: "Upload issue", icon: FileUp },
  "/admin/checks": { label: "Missing details", short: "Missing", icon: ScanSearch },
  "/admin/editions": { label: "All issues", short: "Issues", icon: Send },
  "/admin/changes": { label: "Change history", icon: History },
  "/admin/directory": { label: "Printed directories", icon: Newspaper },
  "/admin/listings": { label: "Directory names", icon: Users },
  "/admin/subjects": { label: "Story subjects", icon: LayoutList },
  "/admin/events": { label: "Events", icon: CalendarDays },
  "/admin/users": { label: "People and access", icon: Users },
  "/admin/restore": { label: "Restore", icon: ArchiveRestore },
};

function Links({ path, onPick }: { path: string; onPick?: () => void }) {
  const { user, access, logout } = useAuth();
  return (
    <>
      {user && adminMenu(user.role, access).map(({ heading, links }) => (
        <section key={heading} className="mb-3">
          <h2 className="px-5 py-2 text-meta font-semibold text-gold">{heading}</h2>
          <ul>
            {links.map((href) => {
              const { label, icon: Icon } = items[href];
              return <li key={href}>
                <Link
                  href={href}
                  prefetch={false}
                  onClick={onPick}
                  aria-current={path === href ? "page" : undefined}
                  className={cn("flex min-h-12 items-center gap-3 px-5 font-medium", path === href ? "bg-newspaper-red font-bold" : "hover:bg-white/10")}
                >
                  <Icon aria-hidden className="size-5.5 shrink-0" strokeWidth={1.8} />
                  {label}
                </Link>
              </li>;
            })}
          </ul>
        </section>
      ))}
      <div className="mt-4 border-t border-white/20 px-5 py-3">
        <p className="text-meta font-semibold text-gold">Signed in</p>
        <p className="break-all">{user?.name || user?.email}</p>
        <Link href="/" className="flex min-h-11 items-center underline underline-offset-4">
          View website
        </Link>
        <button type="button" onClick={logout} className="min-h-11 underline underline-offset-4">
          Log out
        </button>
      </div>
    </>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { user, access } = useAuth();
  const shortcuts = Object.entries(items).filter(([href, { short }]) => short && user && canOpenAdmin(href, user.role, access));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
        Skip to content
      </a>

      <div className="hidden bg-charcoal md:block">
      <nav aria-label="Editor desk" className="on-dark sticky top-0 h-dvh overflow-y-auto text-white [scrollbar-color:rgb(255_255_255/0.4)_transparent] [scrollbar-width:thin]">
        <p className="sticky top-0 bg-charcoal px-5 py-3 font-heading text-headline-list">{site.name}</p>
        <Links path={path} />
      </nav>
      </div>

      <header className="on-dark sticky top-0 z-30 flex min-h-14 items-center justify-between bg-charcoal px-2 text-white md:hidden">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger aria-label="Open menu" className="flex size-11 items-center justify-center">
            <MenuIcon aria-hidden />
          </DialogTrigger>
          <DialogContent title="Editor desk" side="full">
            <div className="on-dark rounded-control bg-charcoal py-2 text-white">
              <Links path={path} onPick={() => setOpen(false)} />
            </div>
          </DialogContent>
        </Dialog>
        <p className="mr-11 flex-1 px-2 font-heading text-headline-list">Editor desk</p>
        <Link href="/" aria-label="View website" className="flex size-11 items-center justify-center">
          <Eye aria-hidden />
        </Link>
      </header>

      <NotificationBell />
      <main id="main" className="min-w-0 p-4 pb-24 md:p-7">
        <OfflineState />
        {children}
      </main>

      {shortcuts.length > 0 && <nav aria-label="Main tasks" className="on-dark fixed inset-x-0 bottom-0 z-30 bg-charcoal pb-[env(safe-area-inset-bottom)] text-white md:hidden">
        <ul className="flex">
          {shortcuts.map(([href, { short, icon: Icon }]) => (
              <li key={href} className="min-w-0 flex-1">
                <Link
                  href={href}
                  prefetch={false}
                  aria-current={path === href ? "page" : undefined}
                  className={cn("flex min-h-15 flex-col items-center justify-center text-xs", path === href && "bg-newspaper-red font-bold")}
                >
                  <Icon aria-hidden className="size-5.5" strokeWidth={1.8} />
                  {short}
                </Link>
              </li>
            ))}
        </ul>
      </nav>}
    </div>
  );
}
