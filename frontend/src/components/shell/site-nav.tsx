"use client";

import { Menu as MenuIcon, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { allGroups, events, navGroups, submitNews, type NavGroup } from "@/lib/nav";

const item = "inline-flex min-h-12 items-center gap-1.5 border-b-3 border-transparent px-3 text-ui font-medium";
const active = "!border-newspaper-red font-bold";

export default function SiteNav({ groups }: { groups?: NavGroup[] } = {}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <nav aria-label="मुख्य" className="on-dark bg-charcoal text-white">
      <div className="page-wrap flex items-center justify-between">
        <ul className="hidden items-center lg:flex">
          <li>
            <Link href="/" aria-current={path === "/" ? "page" : undefined} className={cn(item, path === "/" && active)}>
              मुखपृष्ठ
            </Link>
          </li>
          {(groups ?? navGroups).filter((group) => !group.fullOnly).map((group) => (
            <li key={group.label}>
              <Menu modal={false}>
                <MenuTrigger className={cn(item, group.items.some((i) => i.href === path) && active)}>
                  {group.label}
                </MenuTrigger>
                <MenuContent>
                  {group.items.map((i) => (
                    <MenuItem key={i.href} asChild>
                      <Link href={i.href}>{i.label}</Link>
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            </li>
          ))}
          <li>
            <Link href={events.href} aria-current={path === events.href ? "page" : undefined}
              className={cn(item, (path === events.href || path.startsWith(`${events.href}/`)) && active)}>
              {events.label}
            </Link>
          </li>
        </ul>

        <div className="flex flex-1 items-center justify-between lg:flex-none lg:justify-end">
          <Link href={submitNews.href} className={cn(item, "max-lg:!hidden lg:order-first")}>
            {submitNews.label}
          </Link>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger className={item}>
              <MenuIcon aria-hidden className="size-5" />
              <span className="lg:hidden">मेन्यू</span>
              <span className="hidden lg:inline">सभी विषय</span>
            </DialogTrigger>
            <DialogContent title="सभी विषय" side="full">
              <div className="grid grid-cols-1 gap-x-8 gap-y-6 text-charcoal sm:grid-cols-2 lg:grid-cols-4">
                {(groups ?? allGroups).map((group) => (
                  <section key={group.label}>
                    <h3 className="border-b border-border-dark pb-1 text-meta font-bold text-gold-ink">{group.label}</h3>
                    <ul>
                      {group.items.map((i) => (
                        <li key={i.href} className="border-b border-border">
                          <Link
                            href={i.href}
                            onClick={() => setOpen(false)}
                            aria-current={i.href === path ? "page" : undefined}
                            className="flex min-h-11 items-center py-1 underline-offset-4 hover:underline aria-[current=page]:font-bold aria-[current=page]:text-newspaper-red"
                          >
                            {i.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </DialogContent>
          </Dialog>
          <Link href="/search" className={item}>
            <Search aria-hidden className="size-5" />
            खोजें
          </Link>
        </div>
      </div>
    </nav>
  );
}
