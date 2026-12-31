import Masthead from "@/components/azt/masthead";
import SiteFooter from "@/components/shell/site-footer";
import SiteNav from "@/components/shell/site-nav";
import UtilityBar from "@/components/shell/utility-bar";

import type { Metadata } from "next";
import { Notice } from "@/components/azt/messages";
import { loadSite } from "@/lib/site-api";
import { mediaUrl } from "@/lib/site-content";
import { site } from "@/lib/nav";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await loadSite();
  if (!seo) return {};
  const title = seo.title || site.name;
  const description = seo.description || site.description;
  const images = seo.picture ? [mediaUrl(seo.picture)] : undefined;
  return {
    title: { default: title, template: `%s | ${site.name}` }, description,
    openGraph: { type: "website", locale: "hi_IN", siteName: site.name, title, description, images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const { menus, footer, social, notice } = await loadSite();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
        सीधे सामग्री पर जाएँ
      </a>
      <header>
        <UtilityBar />
        <Masthead />
        <SiteNav groups={menus?.groups} />
        {notice && <div className="page-wrap py-2"><Notice tone="info">{notice.text}</Notice></div>}
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter footer={footer} social={social?.links} />
    </div>
  );
}
