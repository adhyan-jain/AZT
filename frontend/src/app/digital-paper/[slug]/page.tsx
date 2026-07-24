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
  if (!edition) return { title: "Edition not found" };

  return {
    title: `Digital Paper — ${edition.title}`,
    description: `All Zone Times Digital Paper: the digital edition of ${edition.title}. Read the newspaper online.`,
    openGraph: {
      title: `Digital Paper — ${edition.title} | All Zone Times`,
      description: `Digital Paper edition — ${edition.title}`,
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
