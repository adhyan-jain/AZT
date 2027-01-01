"use client";

import type { ComponentPropsWithoutRef } from "react";

export function ReaderImage({ alt, ...props }: ComponentPropsWithoutRef<"img"> & { alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- public media URLs retain their access checks
    <img {...props} alt={alt} onLoad={(event) => { event.currentTarget.dataset.ready = ""; }}
      // A photo that fails must not spill its alt text over the headline. It can fail before React attaches onError.
      ref={(img) => { if (img?.complete && img.currentSrc && !img.naturalWidth) img.dataset.failed = ""; }}
      onError={(event) => { event.currentTarget.dataset.failed = ""; }} />
  );
}
