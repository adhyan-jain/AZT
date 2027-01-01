"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type HTMLAttributes, type TouchEvent } from "react";

export const clampZoom = (zoom: number) => Math.round(Math.min(3, Math.max(0.5, zoom)) * 100) / 100;
export type ViewerMode = "image" | "low" | "text";

export function useCanvasWidth() {
  const canvas = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(600);
  useEffect(() => {
    if (!canvas.current) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.max(1, entry.contentRect.width)));
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  return { canvas, available };
}

const distance = (touches: TouchEvent["touches"]) => Math.hypot(
  touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY,
);
export type Gestures = Pick<HTMLAttributes<HTMLDivElement>, "onTouchStart" | "onTouchMove" | "onTouchEnd" | "onTouchCancel">;

export function usePageGestures(zoom: number, setZoom: (value: number) => void, move: (by: number) => void): Gestures {
  const start = useRef<{ x: number; y: number; span: number; zoom: number } | null>(null);
  return {
    onTouchStart(event) {
      const touch = event.touches[0];
      if (!touch) return;
      start.current = { x: touch.clientX, y: touch.clientY, zoom, span: event.touches.length === 2 ? distance(event.touches) : 0 };
    },
    onTouchMove(event) {
      if (start.current?.span && event.touches.length === 2) setZoom(clampZoom(start.current.zoom * distance(event.touches) / start.current.span));
    },
    onTouchEnd(event) {
      const point = start.current;
      start.current = null;
      if (!point || point.span || point.zoom > 1 || event.touches.length) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const x = touch.clientX - point.x;
      const y = touch.clientY - point.y;
      if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y) * 1.5) move(x < 0 ? 1 : -1);
    },
    onTouchCancel() { start.current = null; },
  };
}

const desktop = () => window.matchMedia("(min-width: 1024px)");
const watchWidth = (callback: () => void) => {
  const media = desktop();
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
};
export function useSpread(requested: boolean) {
  const wide = useSyncExternalStore(watchWidth, () => desktop().matches, () => false);
  return requested && wide;
}

export function usePageTurn(canvas: { current: HTMLDivElement | null }, page: number, enabled: boolean) {
  const previous = useRef(page);
  useEffect(() => {
    const direction = Math.sign(page - previous.current);
    previous.current = page;
    if (!direction || !enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const content = canvas.current?.firstElementChild;
    const turn = content?.animate([
      { transform: `perspective(1600px) rotateY(${direction * 30}deg)`, opacity: .4 },
      { transform: "none", opacity: 1 },
    ], { duration: 450, easing: "cubic-bezier(.16, 1, .3, 1)" });
    return () => turn?.cancel();
  }, [canvas, page, enabled]);
}
