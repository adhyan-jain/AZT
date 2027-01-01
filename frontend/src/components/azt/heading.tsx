import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/** Section title with the short red bar under it. */
export function SectionTitle({ children, href, linkLabel }: { children: ReactNode; href?: string; linkLabel?: string }) {
  return (
    <div className="public-section-head mb-3 flex flex-wrap items-end justify-between gap-x-4">
      <h2 className="border-b-3 border-newspaper-red pb-1 font-heading text-section">{children}</h2>
      {href && linkLabel && <TextLink href={href}>{linkLabel}</TextLink>}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-newspaper-red underline underline-offset-4">
      {children}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="आप यहाँ हैं" className="text-meta text-muted">
      <ol className="flex flex-wrap items-center gap-x-2">
        {items.map((item, i) => (
          <Fragment key={item.label}>
            {i > 0 && <li aria-hidden>›</li>}
            <li>
              {item.href ? (
                <Link href={item.href} className="inline-flex min-h-11 items-center underline underline-offset-4">
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page">{item.label}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function Divider() {
  return (
    <div aria-hidden className="newspaper-divider">
      <span />
    </div>
  );
}
