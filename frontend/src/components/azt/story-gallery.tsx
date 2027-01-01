"use client";

import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ReaderImage } from "@/components/azt/reader-image";

/** All of a story's photos in one place. Photos are shown whole, since news pictures are often very wide or tall. */
export function StoryGallery({ photos }: { photos: { src: string; alt: string }[] }) {
  const [viewport, carousel] = useEmblaCarousel({ loop: true });
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!carousel) return;
    const select = () => setIndex(carousel.selectedScrollSnap());
    carousel.on("select", select);
    return () => { carousel.off("select", select); };
  }, [carousel]);

  return <div className="public-story-photos" role="group" aria-roledescription="carousel" aria-label="Story photos"
    onKeyDown={(event) => { if (event.key === "ArrowLeft") carousel?.scrollPrev(); if (event.key === "ArrowRight") carousel?.scrollNext(); }}>
    <div className="public-story-photos-view public-story-banner-media" ref={viewport}>
      <ul>
        {photos.map((photo, i) => <li key={photo.src} inert={i !== index}>
          <ReaderImage src={photo.src} alt={photo.alt} fetchPriority={i ? undefined : "high"} />
        </li>)}
      </ul>
    </div>
    <button type="button" data-side="previous" aria-label="Previous photo" onClick={() => carousel?.scrollPrev()}><ChevronLeft aria-hidden size={22} /></button>
    <button type="button" data-side="next" aria-label="Next photo" onClick={() => carousel?.scrollNext()}><ChevronRight aria-hidden size={22} /></button>
    <p aria-live="polite">{index + 1} / {photos.length}</p>
  </div>;
}
