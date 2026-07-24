import type { Metadata } from "next";
import { Suspense } from "react";
import ArticlesClient from "./ArticlesClient";

export const metadata: Metadata = {
  title: "News — All Articles",
  description:
    "All news articles from All Zone Times. Read the latest news from Rajasthan and India.",
  openGraph: {
    title: "News — All Zone Times",
    description: "All news articles — All Zone Times monthly Hindi newspaper",
  },
};

export default function ArticlesPage() {
  return (
    <Suspense fallback={null}>
      <ArticlesClient />
    </Suspense>
  );
}
