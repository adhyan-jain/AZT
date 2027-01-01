"use client";

import type { ComponentPropsWithoutRef } from "react";

export function ReaderImage({ alt, ...props }: ComponentPropsWithoutRef<"img"> & { alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- public media URLs retain their access checks
    <img {...props} alt={alt} onLoad={(event) => { event.currentTarget.dataset.ready = ""; }} />
  );
}
