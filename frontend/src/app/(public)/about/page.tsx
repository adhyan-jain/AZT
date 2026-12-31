import { ContentBody, ContentPage, ContentState } from "@/components/azt/site-content";
import { loadSitePage } from "@/lib/site-api";
import { publicMetadata } from "@/lib/metadata";
import { generateMetadata as pageMetadata } from "../pages/[slug]/page";
import Link from "next/link";
import { Breadcrumb } from "@/components/azt/heading";
import { EmptyState } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";
import { contact, issueLinks, site } from "@/lib/nav";

export async function generateMetadata() {
  const metadata = await pageMetadata({ params: Promise.resolve({ slug: "about" }) });
  return metadata.alternates ? metadata : publicMetadata("/about", "About Us");
}

function AboutLinks() {
  return <nav className="mt-4 flex flex-wrap gap-x-5" aria-label="Publication and policies">
    {[
      ["/team", "Our Team"], ["/pages/publication-details", "Publication Details"],
      ["/pages/correction-policy", "Correction Policy"], ["/pages/privacy", "Privacy Policy"],
    ].map(([href, label]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center underline">{label}</Link>)}
  </nav>;
}

export default async function AboutPage() {
  const page = await loadSitePage("about");
  if (page) return <ContentPage title={page.title}>
    <ContentBody body={page.body} />
    <AboutLinks />
  </ContentPage>;
  if (page === null) return <ContentPage title="About Us"><ContentState failed /></ContentPage>;
  return (
    <div className="page-wrap max-w-3xl py-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "About Us" }]} />
      <h1 className="font-heading text-headline-lead">About Us</h1>
      <p className="my-4 text-deck">
        {site.name}: {site.description}।
      </p>
      <EmptyState title="विस्तृत परिचय अभी जोड़ा जाना है" text="संपादक और टीम का परिचय अख़बार से पुष्टि होने के बाद यहाँ दिखेगा।">
        <Link href={issueLinks.current.href} className={buttonClass("primary")}>
          {issueLinks.current.label}
        </Link>
        <Link href={contact.href} className={buttonClass("secondary")}>
          {contact.label}
        </Link>
      </EmptyState>
      <AboutLinks />
    </div>
  );
}
