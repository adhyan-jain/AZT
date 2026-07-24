import { redirect } from "next/navigation";

interface CategorySlugRedirectProps {
  params: Promise<{ slug: string }>;
}

export default async function CategorySlugRedirect({
  params,
}: CategorySlugRedirectProps) {
  const { slug } = await params;
  redirect(`/articles?category=${slug}`);
}
