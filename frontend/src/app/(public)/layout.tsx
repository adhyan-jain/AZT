import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import { publicFont } from "@/lib/public-font";
import { InstallPromptProvider } from "@/components/shell/install-prompt-card";
import PublicHeader from "@/components/shell/public-header";
import SiteFooter from "@/components/shell/site-footer";
import "./reader.css";
import "./reader-motion.css";
import { Notice } from "@/components/azt/messages";
import { loadSite, loadSiteList } from "@/lib/site-api";
import { mediaUrl } from "@/lib/site-content";
import { site } from "@/lib/nav";
import { jsonLdText } from "@/lib/metadata";
import { publicationBrand } from "@/lib/publication";

export const viewport: Viewport = { themeColor: "#c01010" };

export async function generateMetadata(): Promise<Metadata> {
  const { seo, publication } = await loadSite();
  const brand = publicationBrand(publication);
  const appleWebApp: Metadata["appleWebApp"] = {
    capable: true,
    title: brand.name,
    statusBarStyle: "default",
  };
  const title = seo?.title || brand.name;
  const description = seo?.description || brand.description;
  const images = seo?.picture ? [mediaUrl(seo.picture)] : undefined;
  return {
    title: { default: title, template: `%s | ${brand.name}` }, description,
    appleWebApp,
    openGraph: { type: "website", locale: "en_IN", siteName: brand.name, title, description, images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [{ menus, footer, social, notice, publication }, galleries] = await Promise.all([loadSite(), loadSiteList("/galleries")]);
  const brand = publicationBrand(publication);
  const organization = {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: brand.name,
    url: site.url,
    description: brand.description,
    slogan: brand.tagline,
  };
  return (
    <div className={`public-site public-reader flex min-h-dvh flex-col ${publicFont.variable}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(organization) }} />
      <InstallPromptProvider name={brand.name}>
        <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
          Skip to content
        </a>
        <PublicHeader groups={menus?.groups} name={brand.name} tagline={brand.tagline} fontClass={publicFont.variable} photos={galleries?.length !== 0} />
        {notice && <div className="page-wrap py-2"><Notice tone="info">{notice.text}</Notice></div>}
        <main id="main" className="min-w-0 flex-1" tabIndex={-1}>
          <ViewTransition default="none" update="reader-route">
            <div>{children}</div>
          </ViewTransition>
        </main>
        <SiteFooter brand={brand} footer={footer} social={social?.links} />
      </InstallPromptProvider>
    </div>
  );
}
