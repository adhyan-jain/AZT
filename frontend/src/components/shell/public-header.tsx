"use client";

import { ChevronDown, Download, House, Images, Menu as MenuIcon, Newspaper, Search, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as RadixDialog } from "radix-ui";
import { useEffect, useId, useRef, useState } from "react";
import { ActiveIndicator } from "@/components/azt/active-indicator";
import { Dialog, DialogClose, DialogTrigger } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { allGroups, issueLinks, site, submitNews, type NavGroup } from "@/lib/nav";
import { useInstallPrompt } from "./install-prompt-card";
import UtilityBar from "./utility-bar";

const [main, community, delhi, special, lifestyle, library, connect] = allGroups;
const defaultGroups: NavGroup[] = [
  { ...main, fullOnly: true }, community, delhi,
  { ...special, items: [...special.items, { label: "Events", href: "/events" }] },
  lifestyle,
  { label: "Photos & Videos", items: library.items.filter(({ href }) => href.includes("gallery")) },
  { label: "About Us", items: [
    connect.items[0], { label: "Our Achievements", href: "/achievements" }, { label: "Our Team", href: "/team" },
    library.items[4], ...connect.items.filter(({ href }) => href === "/advertise" || href === "/contact"),
  ] },
  { ...library, fullOnly: true, items: library.items.slice(0, 2) },
  { ...connect, fullOnly: true, items: connect.items.filter(({ href }) => !["/about", "/contact", "/advertise"].includes(href)) },
];

function menuGroups(groups?: NavGroup[]) {
  const seeded = groups?.length === allGroups.length && groups.every((group, i) =>
    group.label === allGroups[i].label &&
    Boolean(group.fullOnly) === (i === 0 || i === allGroups.length - 1) &&
    group.items.length === allGroups[i].items.length &&
    group.items.every((item, j) => {
      const original = allGroups[i].items[j];
      return item.href === original.href && item.label === original.label;
    }));
  return !groups || seeded ? defaultGroups : groups;
}

const dock = [
  { href: "/", label: "Home", icon: House },
  { href: "/communities", label: "Community", icon: Users },
  { href: issueLinks.current.href, label: "Newspaper", icon: Newspaper },
  { href: "/gallery", label: "Photos", icon: Images },
];

const isCurrent = (path: string, href: string) =>
  href.startsWith("/") && (path === href || (href !== "/" && path.startsWith(href + "/")));

export default function PublicHeader({ groups, fontClass, container }: { groups?: NavGroup[]; fontClass: string; container?: HTMLElement }) {
  const path = usePathname();
  const dockIndicator = useId();
  const [menu, setMenu] = useState<string>();
  const [full, setFull] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const { canInstallInMenu, hasBeforeInstallPrompt, promptInstall } = useInstallPrompt();
  const navigation = menuGroups(groups);
  const openedFrom = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const view = container?.ownerDocument.defaultView ?? window;
    let last = view.scrollY;
    const scroll = () => {
      const y = Math.max(view.scrollY, 0);
      setScrolled(y > 40);
      if (Math.abs(y - last) <= 6 && y > 40) return;
      const up = y > 500 && y > last;
      setHidden(up);
      if (up) setMenu(undefined);
      last = y;
    };
    scroll();
    view.addEventListener("scroll", scroll, { passive: true });
    return () => view.removeEventListener("scroll", scroll);
  }, [container]);

  const trigger = (mobile: boolean) => (
    <DialogTrigger className={mobile ? "public-dock-menu" : "public-icon public-desktop-menu"} aria-label="Menu" lang="en"
      onClick={(event) => { openedFrom.current = event.currentTarget; }}>
      <MenuIcon aria-hidden />
      {mobile && <span>Menu</span>}
    </DialogTrigger>
  );

  return (
    <Dialog open={full} onOpenChange={setFull}>
      <header className="public-header" data-scrolled={scrolled} data-hidden={hidden}>
        <div className="page-wrap public-header-inner">
          <Link className="public-brand" href="/">{site.name}</Link>
          <nav className="public-nav" aria-label="Main" lang="en">
            <ul>
              <li><Link aria-current={path === "/" ? "page" : undefined} href="/">Home</Link></li>
              {navigation.filter((group) => !group.fullOnly).map((group) => (
                <li key={group.label}>
                  <Menu modal={false} open={menu === group.label}
                    onOpenChange={(open) => setMenu((current) => open ? group.label : current === group.label ? undefined : current)}>
                    <MenuTrigger data-current={group.items.some((item) => isCurrent(path, item.href))}>
                      {group.label}<ChevronDown aria-hidden size={15} />
                    </MenuTrigger>
                    <MenuContent className={`public-dropdown ${fontClass} ${container ? "" : "public-reader-dropdown"}`} collisionPadding={12} container={container}>
                      {group.items.map((item) => (
                        <MenuItem key={item.href} asChild>
                          <Link href={item.href} aria-current={path === item.href ? "page" : undefined} lang="en">{item.label}</Link>
                        </MenuItem>
                      ))}
                    </MenuContent>
                  </Menu>
                </li>
              ))}
            </ul>
          </nav>
          <Link href="/search" aria-label="Search" lang="en" className="public-icon public-search"><Search aria-hidden /></Link>
          <Link href={issueLinks.current.href} className="public-button public-header-paper" lang="en">Read the Paper</Link>
          {trigger(false)}
        </div>
      </header>
      <nav aria-label="Quick links" className="public-dock" lang="en">
        {dock.map(({ href, label, icon: Icon }) => (
          <Link href={href} key={href} aria-current={isCurrent(path, href) ? "page" : undefined}>
            <Icon size={22} aria-hidden /><span>{label}</span>
            {!container && isCurrent(path, href) && <ActiveIndicator group={dockIndicator} />}
          </Link>
        ))}
        {trigger(true)}
      </nav>
      <RadixDialog.Portal container={container}>
        <RadixDialog.Overlay className={`fixed inset-0 z-40 bg-black/60 ${container ? "" : "public-menu-overlay"}`} />
        <RadixDialog.Content className={`public-full-menu ${fontClass} ${container ? "" : "public-reader-menu"}`} aria-describedby={undefined}
          onCloseAutoFocus={(event) => { event.preventDefault(); openedFrom.current?.focus(); }}>
          <div className="page-wrap">
            <div className="flex items-center justify-between gap-3">
              <RadixDialog.Title lang="en" className="text-2xl font-bold">Menu</RadixDialog.Title>
              <DialogClose aria-label="बंद करें" className="public-icon"><X aria-hidden /></DialogClose>
            </div>
            <div className="flex flex-wrap gap-3">
              <DialogClose asChild><Link href={issueLinks.current.href} className="public-button public-button-white" lang="en">Read the Paper</Link></DialogClose>
              <DialogClose asChild><Link href={submitNews.href} className="public-button public-button-outline" lang="en">{submitNews.label}</Link></DialogClose>
              {canInstallInMenu && (
                <button
                  type="button"
                  className="public-button public-button-outline gap-2"
                  onClick={() => {
                    if (hasBeforeInstallPrompt) {
                      setFull(false);
                      void promptInstall();
                    } else {
                      setShowIosHelp((current) => !current);
                    }
                  }}
                >
                  <Download size={18} aria-hidden />
                  ऐप डाउनलोड करें
                </button>
              )}
            </div>
            {canInstallInMenu && showIosHelp && !hasBeforeInstallPrompt && (
              <p className="mt-2 text-sm text-white/90">
                1. <strong>Share</strong> दबाएँ → 2. <strong>Add to Home Screen</strong> चुनें।
              </p>
            )}
            <div className="public-menu-groups" lang="en">
              {navigation.map((group) => <div key={group.label}>
                <h2>{group.label}</h2>
                <ul>{group.items.map((item) => <li key={item.href}>
                  <DialogClose asChild>
                    <Link aria-current={path === item.href ? "page" : undefined} href={item.href}>{item.label}</Link>
                  </DialogClose>
                </li>)}</ul>
              </div>)}
              <div>
                <h2>Account</h2>
                <DialogClose asChild><Link href="/login">Staff Login</Link></DialogClose>
                <UtilityBar onNavigate={() => setFull(false)} compact />
              </div>
            </div>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </Dialog>
  );
}
