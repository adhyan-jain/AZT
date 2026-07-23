import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "All Zone Times | Delhi NCR Monthly Hindi Newspaper",
    template: "%s | All Zone Times",
  },
  description:
    "All Zone Times — a Delhi NCR monthly Hindi newspaper for localities, communities, Digital Paper issues, and curated news.",
  keywords: [
    "हिंदी समाचार",
    "Hindi newspaper",
    "All Zone Times",
    "Delhi NCR newspaper",
    "monthly newspaper",
    "local news",
    "community news",
    "Digital Paper",
    "regional news",
  ],
  authors: [{ name: "All Zone Times" }],
  openGraph: {
    type: "website",
    locale: "hi_IN",
    siteName: "All Zone Times",
    title: "All Zone Times — Delhi NCR monthly Hindi newspaper",
    description:
      "A Delhi NCR community newspaper with monthly Digital Paper issues, localities, communities, and recent news.",
  },
  twitter: {
    card: "summary_large_image",
    title: "All Zone Times — Delhi NCR monthly Hindi newspaper",
    description:
      "A Delhi NCR community newspaper with monthly Digital Paper issues, localities, communities, and recent news.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hi" dir="ltr">
      <head>
        <meta name="theme-color" content="#B5121B" />
        <link rel="canonical" href="https://allzonetimes.com" />
        <meta name="author" content="All Zone Times" />
        <meta name="publisher" content="All Zone Times" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "Organization",
                  "@id": "https://allzonetimes.com/#org",
                  name: "All Zone Times",
                  url: "https://allzonetimes.com",
                  logo: "https://allzonetimes.com/file.svg",
                  sameAs: [],
                },
                {
                  "@type": "WebSite",
                  "@id": "https://allzonetimes.com/#website",
                  url: "https://allzonetimes.com",
                  name: "All Zone Times",
                  publisher: { "@id": "https://allzonetimes.com/#org" },
                },
                {
                  "@type": "NewsMediaOrganization",
                  name: "All Zone Times",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://allzonetimes.com/file.svg",
                  },
                  sameAs: [],
                },
              ],
            }),
          }}
        />
      </head>
      <body className="min-h-screen flex flex-col">
        <AuthProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
