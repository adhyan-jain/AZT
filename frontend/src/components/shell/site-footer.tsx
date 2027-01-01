import Link from "next/link";
import { advertise, contact, correction, issueLinks, site, submissionStatus, submitNews, type NavGroup } from "@/lib/nav";

const columns: NavGroup[] = [
  { label: "Newspaper", items: [issueLinks.current, issueLinks.archive, { label: "Latest News", href: "/articles" }] },
  { label: "About Us", items: [
    { label: "All Zone Times", href: "/about" }, { label: "Our Achievements", href: "/achievements" },
    { label: "Our Team", href: "/team" }, { label: "Directory", href: "/directory" },
  ] },
  { label: "Get in Touch", items: [submitNews, advertise, contact, correction, submissionStatus, { label: "Staff Login", href: "/login" }] },
];

export const defaultFooter = { description: site.description, groups: columns };

export default function SiteFooter({ footer = defaultFooter, social = [] }: { footer?: typeof defaultFooter; social?: { label: string; href: string }[] } = {}) {
  return (
    <footer className="public-footer on-dark mt-12 bg-charcoal text-white">
      <div className="public-footer-grid page-wrap grid gap-8 py-10 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="public-footer-brand font-heading text-headline-story text-newspaper-red-light">{site.name}</p>
          <p className="mt-2 max-w-xs text-on-dark-muted">{footer.description}</p>
        </div>
        {social.length > 0 && <nav aria-label="Social links">
          <ul>{social.map((link) => <li key={link.href}><a href={link.href} rel="noreferrer" className="inline-flex min-h-11 items-center underline">{link.label}</a></li>)}</ul>
        </nav>}
        {footer.groups.map((col) => (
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
        © {new Date().getFullYear()} {site.name}
      </p>
    </footer>
  );
}
