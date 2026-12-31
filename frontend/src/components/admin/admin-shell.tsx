"use client";

import { ArchiveRestore, CalendarDays, Eye, FileUp, History, Images, Inbox, LayoutList, Menu as MenuIcon, Newspaper, PenLine, ScanSearch, Send, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { OfflineState } from "@/components/admin/page-parts";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { canOpenAdmin } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth";
import { site } from "@/lib/nav";
import { cn } from "@/lib/cn";

/** `short` puts an item in the phone's bottom bar. */
const items = [
  { href: "/admin/articles", label: "संपादकीय कतार", short: "कतार", icon: LayoutList },
  { href: "/admin/articles/bin", label: "खबरों का कूड़ेदान", icon: ArchiveRestore },
  { href: "/admin/inbox", label: "पाठक संदेश", icon: Inbox },
  { href: "/admin/articles/new", label: "नई खबर", short: "नई खबर", icon: PenLine },
  { href: "/admin/media", label: "मीडिया", short: "मीडिया", icon: Images },
  { href: "/admin/editions/new", label: "अंक अपलोड", icon: FileUp },
  { href: "/admin/checks", label: "पन्नों की जाँच", short: "जाँच", icon: ScanSearch },
  { href: "/admin/editions", label: "प्रकाशन", short: "प्रकाशन", icon: Send },
  { href: "/admin/changes", label: "बदलाव", icon: History },
  { href: "/admin/directory", label: "निर्देशिका", icon: Newspaper },
  { href: "/admin/events", label: "कार्यक्रम", icon: CalendarDays },
  { href: "/admin/users", label: "लोग और अनुमति", icon: Users },
  { href: "/admin/restore", label: "वापस पाएँ", icon: ArchiveRestore },
];

function Links({ path, onPick }: { path: string; onPick?: () => void }) {
  const { user, access, logout } = useAuth();
  return (
    <>
      <ul>
        {items.filter(({ href }) => user && canOpenAdmin(href, user.role, access)).map(({ href, label, icon: Icon }) => (
          <li key={href}>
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
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-white/20 px-5 py-3">
        <p className="text-meta font-semibold text-gold">लॉगिन</p>
        <p className="break-all">{user?.name || user?.email}</p>
        <Link href="/" className="flex min-h-11 items-center underline underline-offset-4">
          वेबसाइट देखें
        </Link>
        <button type="button" onClick={logout} className="min-h-11 underline underline-offset-4">
          लॉगआउट
        </button>
      </div>
    </>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { user, access } = useAuth();
  const shortcuts = items.filter(({ href, short }) => short && user && canOpenAdmin(href, user.role, access));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
        सीधे सामग्री पर जाएँ
      </a>

      <div className="hidden bg-charcoal md:block">
      <nav aria-label="संपादन" className="on-dark sticky top-0 h-dvh overflow-y-auto text-white">
        <p className="px-5 py-3 font-heading text-section">{site.name}</p>
        <Links path={path} />
      </nav>
      </div>

      <header className="on-dark sticky top-0 z-30 flex min-h-14 items-center justify-between bg-charcoal px-2 text-white md:hidden">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger aria-label="पूरा मेन्यू" className="flex size-11 items-center justify-center">
            <MenuIcon aria-hidden />
          </DialogTrigger>
          <DialogContent title="संपादन" side="full">
            <div className="on-dark rounded-control bg-charcoal py-2 text-white">
              <Links path={path} onPick={() => setOpen(false)} />
            </div>
          </DialogContent>
        </Dialog>
        <p className="flex-1 px-2 font-heading text-headline-list">संपादन</p>
        <Link href="/" aria-label="वेबसाइट देखें" className="flex size-11 items-center justify-center">
          <Eye aria-hidden />
        </Link>
      </header>

      <main id="main" className="min-w-0 p-4 pb-24 md:p-7">
        <OfflineState />
        {children}
      </main>

      {shortcuts.length > 0 && <nav aria-label="मुख्य काम" className="on-dark fixed inset-x-0 bottom-0 z-30 bg-charcoal pb-[env(safe-area-inset-bottom)] text-white md:hidden">
        <ul className="flex">
          {shortcuts.map(({ href, short, icon: Icon }) => (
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
