import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/azt/messages";
import ArticlesClient from "./ArticlesClient";

export const metadata: Metadata = {
  title: "Latest News",
  description: "All published news from All Zone Times.",
  alternates: { canonical: "/articles" },
};

export default function ArticlesPage() {
  return (
    <Suspense
      fallback={
        <div className="page-wrap">
          <LoadingState />
        </div>
      }
    >
      <ArticlesClient />
    </Suspense>
  );
}
