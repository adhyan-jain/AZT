import Link from "next/link";
import { defaultFooter, footerDescription } from "@/lib/nav";
import { publicationBrand, type PublicationBrand } from "@/lib/publication";
import type { SiteContent } from "@/lib/site-content";

export default function SiteFooter({ footer, social = [], brand = publicationBrand() }: {
  footer?: SiteContent["footer"]; social?: { label: string; href: string }[]; brand?: PublicationBrand;
} = {}) {
  const description = footerDescription(brand, footer);
  const groups = footer?.groups ?? defaultFooter(brand).groups;
  return (
    <footer className="public-footer on-dark mt-12 bg-charcoal text-white">
      <div className="public-footer-grid page-wrap grid gap-8 py-10 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="public-footer-brand font-heading text-headline-story text-newspaper-red-light">{brand.name}</p>
          <p className="mt-2 max-w-xs text-on-dark-muted">{description}</p>
        </div>
        {social.length > 0 && <nav aria-label="Social links">
          <ul>{social.map((link) => <li key={link.href}><a href={link.href} rel="noreferrer" className="inline-flex min-h-11 items-center underline">{link.label}</a></li>)}</ul>
        </nav>}
        {groups.map((col) => (
          <nav key={col.label} aria-label={col.label}>
            <h2 className="border-b border-white/20 pb-1 font-bold text-gold">{col.label}</h2>
            <ul>
              {col.items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className="page-wrap border-t border-white/20 py-4 text-meta text-on-dark-muted">
        © {new Date().getFullYear()} {brand.name}
      </p>
    </footer>
  );
}
