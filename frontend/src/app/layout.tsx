import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Tiro_Devanagari_Hindi } from "next/font/google";
import ReauthDialog from "@/components/admin/reauth-dialog";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/lib/auth";
import { site } from "@/lib/nav";
import "./globals.css";

const noto = Noto_Sans_Devanagari({ subsets: ["devanagari", "latin"], variable: "--font-noto-deva", display: "swap" });
const tiro = Tiro_Devanagari_Hindi({ subsets: ["devanagari", "latin"], weight: "400", variable: "--font-tiro-deva", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} | Monthly Newspaper`, template: `%s | ${site.name}` },
  description: site.description,
  alternates: { types: { "application/rss+xml": "/rss.xml" } },
  openGraph: { type: "website", locale: "en_IN", siteName: site.name, title: site.name, description: site.description },
  twitter: { card: "summary", title: site.name, description: site.description },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#b5121b" };

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "NewsMediaOrganization",
  name: site.name,
  alternateName: "All Zone Times",
  url: site.url,
  description: site.description,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="hi" data-scroll-behavior="smooth" className={`${noto.variable} ${tiro.variable}`}>
      <body className="min-h-dvh antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
        <AuthProvider>
          <ToastProvider>{children}<ReauthDialog /></ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
