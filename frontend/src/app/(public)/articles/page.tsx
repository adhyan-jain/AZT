import { publicMetadata } from "@/lib/public-metadata";
import { loadPublicationBrand } from "@/lib/site-api";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/azt/messages";
import ArticlesClient from "./ArticlesClient";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await loadPublicationBrand();
  return publicMetadata("/articles", "Latest News", `All published news from ${name}.`);
}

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
