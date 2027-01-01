"use client";

import { LoadError } from "@/components/azt/retry";

export default function PublicError({ reset }: { reset: () => void }) {
  return <div className="page-wrap public-page">
    <LoadError message="यह पेज अभी नहीं खुल सका।" onRetry={reset} />
  </div>;
}
