import Link from "next/link";
import { AboutTabs, PublicSectionTitle, TimelineCards } from "@/components/azt/public-sections";
import { ContentBody, ContentState } from "@/components/azt/site-content";
import { loadSite, loadSiteList, loadSitePage } from "@/lib/site-api";
import { publicMetadata } from "@/lib/metadata";
import { mediaUrl, type Team, type Timeline } from "@/lib/site-content";
import { generateMetadata as pageMetadata } from "../pages/[slug]/page";
import { issueLinks, site } from "@/lib/nav";
import { TeamCards } from "@/components/azt/team-cards";

export async function generateMetadata() {
  const metadata = await pageMetadata({ params: Promise.resolve({ slug: "about" }) });
  return metadata.alternates ? metadata : publicMetadata("/about", "About Us");
}

export default async function AboutPage() {
  const [page, { publication }, entries, members] = await Promise.all([
    loadSitePage("about"), loadSite(), loadSiteList<Timeline>("/timeline?limit=3"), loadSiteList<Team>("/team"),
  ]);
  return <div className="public-page">
    <div className="page-wrap">
      <h1>{page?.title || "About Us"}</h1>
      <AboutTabs active="/about" />
    </div>
    {page?.seo.picture && <div className="public-about-hero">
      {/* eslint-disable-next-line @next/next/no-img-element -- same-origin cleared CMS media */}
      <img src={mediaUrl(page.seo.picture)} alt="" width={1440} height={680} />
    </div>}
    <div className="page-wrap py-6">
      {page?.body ? <ContentBody body={page.body} /> : page === null ? <ContentState failed />
        : <p className="public-intro">{publication?.description || site.description}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href={issueLinks.current.href} className="public-button">Read the Paper</Link>
        <Link href="/contact" className="public-button public-button-outline">Contact</Link>
      </div>
    </div>
    {(!!entries?.length || entries === null) && <section className="public-section public-about-band">
      <div className="page-wrap public-about-grid">
        <div className="public-about-intro"><PublicSectionTitle title="Our Achievements" href="/achievements" /></div>
        {entries?.length ? <TimelineCards entries={entries} /> : <ContentState failed />}
      </div>
    </section>}
    {(!!members?.length || members === null) && <section className="page-wrap public-section" id="team">
      <PublicSectionTitle title="Our Team" href="/team" />
      {members?.length ? <TeamCards members={members.slice(0, 4)} level={3} /> : <ContentState failed />}
    </section>}
    <nav className="page-wrap public-pills" aria-label="Publication and policies" lang="en">
      <Link href="/pages/publication-details">Publication Details</Link>
      <Link href="/pages/correction-policy">Correction Policy</Link>
      <Link href="/pages/privacy">Privacy Policy</Link>
    </nav>
  </div>;
}
