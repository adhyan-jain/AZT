import { redirect } from "next/navigation";

interface EpaperRedirectProps {
  params: Promise<{ slug: string }>;
}

export default async function EpaperRedirectPage({ params }: EpaperRedirectProps) {
  const { slug } = await params;
  redirect(`/digital-paper/${slug}`);
}
