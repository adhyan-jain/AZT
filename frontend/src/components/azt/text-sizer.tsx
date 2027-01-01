"use client";

import { useEffect, useSyncExternalStore } from "react";

const SIZES = [18, 20, 22, 26];
const KEY = "azt_text_size";
const EVENT = "azt-text-size";

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

const read = () => {
  try {
    const stored = Number(localStorage.getItem(KEY));
    return SIZES.includes(stored) ? stored : SIZES[0];
  } catch {
    return SIZES[0];
  }
};

/** Sets --article-size for `.article-content`; remembered on this device. */
export default function TextSizer() {
  const size = useSyncExternalStore(subscribe, read, () => SIZES[0]);
  const index = SIZES.indexOf(size);

  useEffect(() => {
    document.documentElement.style.setProperty("--article-size", `${size / 16}rem`);
  }, [size]);

  const set = (next: number) => {
    localStorage.setItem(KEY, String(SIZES[next]));
    window.dispatchEvent(new Event(EVENT));
  };

  const button = "min-h-12 min-w-12 text-ui font-semibold hover:bg-cream-dark disabled:text-muted";
  return (
    <div role="group" aria-label="Text size" className="inline-flex w-fit items-center rounded-control border border-control bg-paper">
      <button type="button" className={button} disabled={index === 0} onClick={() => set(index - 1)} aria-label="Decrease text size">
        A-
      </button>
      <output className="min-w-12 border-x border-border text-center tabular-nums" aria-live="polite">
        {size}
      </output>
      <button type="button" className={button} disabled={index === SIZES.length - 1} onClick={() => set(index + 1)} aria-label="Increase text size">
        A+
      </button>
    </div>
  );
}
