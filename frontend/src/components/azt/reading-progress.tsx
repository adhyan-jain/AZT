"use client";

import { useEffect, useRef } from "react";

export function ReadingProgress() {
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bar = fill.current;
    const article = bar?.closest("article");
    const track = bar?.parentElement;
    if (!bar || !article || !track) return;
    let frame = 0;
    let percent = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const { top, height } = article.getBoundingClientRect();
        const distance = height - window.innerHeight;
        const progress = distance > 0 ? Math.min(1, Math.max(0, -top / distance)) : Number(top + height <= window.innerHeight);
        bar.style.transform = `scaleX(${progress})`;
        const rounded = Math.round(progress * 100);
        if (rounded !== percent) {
          percent = rounded;
          track.setAttribute("aria-valuenow", String(percent));
        }
      });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(article);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return <div className="public-read-progress" role="progressbar" aria-label="Reading progress" aria-valuenow={0}>
    <span ref={fill} />
  </div>;
}
