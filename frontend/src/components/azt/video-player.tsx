"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Video } from "@/lib/site-content";

export default function VideoPlayer({ video, feature = false, level = 2 }: { video: Video; feature?: boolean; level?: 2 | 3 }) {
  const [play, setPlay] = useState(false);
  const [error, setError] = useState(false);
  const Heading = `h${level}` as const;
  return (
    <article className={feature ? "public-video" : undefined}>
      <Heading className="mb-2 font-heading text-headline-story">{video.title}</Heading>
      {video.youtubeId ? (
        play ? <iframe className="aspect-video w-full" title={video.title} src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1`}
          referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          : feature && video.poster ? <button type="button" className="public-video-poster" onClick={() => setPlay(true)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- same-origin cleared CMS media */}
            <img src={video.poster.url} alt="" width={640} height={360} loading="lazy"
              style={{ objectPosition: `${video.poster.focalX * 100}% ${video.poster.focalY * 100}%` }} />
            <span>वीडियो चलाएँ</span>
          </button> : <Button variant="secondary" onClick={() => setPlay(true)}>YouTube वीडियो चलाएँ</Button>
      ) : video.source && (
        <>
          <video className="w-full" controls preload="none" poster={video.poster?.url} onError={() => setError(true)} aria-label={video.title}>
            <source src={video.source} type="video/mp4" onError={() => setError(true)} />
            {video.subtitles && <track src={video.subtitles} kind="captions" srcLang="hi" label="हिंदी" default />}
          </video>
          {error && <p role="alert">वीडियो नहीं चल सका।</p>}
        </>
      )}
    </article>
  );
}
