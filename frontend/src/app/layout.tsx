import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Tiro_Devanagari_Hindi } from "next/font/google";
import ReauthDialog from "@/components/admin/reauth-dialog";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/lib/auth";
import { site } from "@/lib/nav";
import { loadPublicationBrand } from "@/lib/site-api";
import "./globals.css";

const noto = Noto_Sans_Devanagari({ subsets: ["devanagari", "latin"], variable: "--font-noto-deva", display: "swap" });
const tiro = Tiro_Devanagari_Hindi({ subsets: ["devanagari", "latin"], weight: "400", variable: "--font-tiro-deva", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { name, description } = await loadPublicationBrand();
  return {
    metadataBase: new URL(site.url),
    title: { default: `${name} | Monthly Newspaper`, template: `%s | ${name}` },
    description,
    alternates: { types: { "application/rss+xml": "/rss.xml" } },
    openGraph: { type: "website", locale: "en_IN", siteName: name, title: name, description },
    twitter: { card: "summary", title: name, description },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: "#b5121b" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="hi" data-scroll-behavior="smooth" className={`${noto.variable} ${tiro.variable}`}>
      <body className="min-h-dvh antialiased">
        <AuthProvider>
          <ToastProvider>{children}<ReauthDialog /></ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
