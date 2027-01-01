import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import { publicFont } from "@/lib/public-font";
import { InstallPromptProvider } from "@/components/shell/install-prompt-card";
import PublicHeader from "@/components/shell/public-header";
import SiteFooter from "@/components/shell/site-footer";
import "./reader.css";
import "./reader-motion.css";
import { Notice } from "@/components/azt/messages";
import { loadSite } from "@/lib/site-api";
import { mediaUrl } from "@/lib/site-content";
import { site } from "@/lib/nav";

export const viewport: Viewport = { themeColor: "#c01010" };

export async function generateMetadata(): Promise<Metadata> {
  const appleWebApp: Metadata["appleWebApp"] = {
    capable: true,
    title: site.name,
    statusBarStyle: "default",
  };
  const { seo } = await loadSite();
  if (!seo) return { appleWebApp };
  const title = seo.title || site.name;
  const description = seo.description || site.description;
  const images = seo.picture ? [mediaUrl(seo.picture)] : undefined;
  return {
    title: { default: title, template: `%s | ${site.name}` }, description,
    appleWebApp,
    openGraph: { type: "website", locale: "hi_IN", siteName: site.name, title, description, images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const { menus, footer, social, notice } = await loadSite();
  return (
    <div className={`public-site public-reader flex min-h-dvh flex-col ${publicFont.variable}`}>
      <InstallPromptProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
          सीधे सामग्री पर जाएँ
        </a>
        <PublicHeader groups={menus?.groups} fontClass={publicFont.variable} />
        {notice && <div className="page-wrap py-2"><Notice tone="info">{notice.text}</Notice></div>}
        <main id="main" className="min-w-0 flex-1" tabIndex={-1}>
          <ViewTransition default="none" update="reader-route">
            <div>{children}</div>
          </ViewTransition>
        </main>
        <SiteFooter footer={footer} social={social?.links} />
      </InstallPromptProvider>
    </div>
  );
}
