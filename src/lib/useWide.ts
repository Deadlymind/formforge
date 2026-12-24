"use client";
import { type RefObject, useEffect, useState } from "react";

/** How wide an element is, in CSS pixels. 0 until it is known. Takes the element itself, because it may come and go. */
export function useWide(element: HTMLElement | null): number {
  const [wide, setWide] = useState(0);
  useEffect(() => {
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => setWide(Math.floor(entry.contentRect.width)));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [element]);
  return wide;
}

/** True once an element has come close to the window, and from then on. */
export function useNear(ref: RefObject<HTMLElement | null>, margin = "400px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        // While a page starts, several reports can arrive at once: any of them counts.
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: margin },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [ref, margin, near]);
  return near;
}
