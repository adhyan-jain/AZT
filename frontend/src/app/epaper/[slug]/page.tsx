import type { Metadata } from "next";
import { mockEditions } from "@/lib/mock-data";
import { notFound } from "next/navigation";
import EpaperViewerClient from "./EpaperViewerClient";

interface EpaperPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: EpaperPageProps): Promise<Metadata> {
  const { slug } = await params;
  const edition = mockEditions.find((e) => e.slug === slug);
  if (!edition) return { title: "संस्करण नहीं मिला" };

  return {
    title: `Digital Paper — ${edition.title}`,
    description: `ऑल ज़ोन टाइम्स Digital Paper: ${edition.title} का डिजिटल संस्करण। ऑनलाइन अखबार पढ़ें।`,
    openGraph: {
      title: `Digital Paper — ${edition.title} | ऑल ज़ोन टाइम्स`,
      description: `${edition.title} का डिजिटल Digital Paper संस्करण`,
    },
  };
}

export async function generateStaticParams() {
  return mockEditions.map((edition) => ({
    slug: edition.slug,
  }));
}

export default async function EpaperPage({ params }: EpaperPageProps) {
  const { slug } = await params;
  const edition = mockEditions.find((e) => e.slug === slug);

  if (!edition) {
    notFound();
  }

  return <EpaperViewerClient edition={edition} />;
}
