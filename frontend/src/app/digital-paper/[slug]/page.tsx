import type { Metadata } from "next";
import { fetchEdition } from "@/lib/api";
import { notFound } from "next/navigation";
import EpaperViewerClient from "./EpaperViewerClient";

interface EpaperPageProps {
  params: Promise<{ slug: string }>;
}

async function loadEdition(slug: string) {
  try {
    const res = await fetchEdition(slug);
    return res.data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: EpaperPageProps): Promise<Metadata> {
  const { slug } = await params;
  const edition = await loadEdition(slug);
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

export default async function EpaperPage({ params }: EpaperPageProps) {
  const { slug } = await params;
  const edition = await loadEdition(slug);

  if (!edition) {
    notFound();
  }

  return <EpaperViewerClient edition={edition} />;
}
