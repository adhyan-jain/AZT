import { Skeleton } from "@/components/azt/messages";

export default function Loading() {
  return <div className="page-wrap space-y-4 py-8" role="status">
    <span className="sr-only">लोड हो रहा है…</span>
    <Skeleton className="h-4 w-24" />
    <Skeleton className="h-8 w-3/4" />
    <Skeleton className="aspect-video max-h-96 w-full" />
    <Skeleton className="h-5 w-2/3" />
  </div>;
}
