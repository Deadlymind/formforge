"use client";
import { type RefObject, useEffect, useState } from "react";

/** How wide an element is, in CSS pixels. 0 until it is known. */
export function useWide(ref: RefObject<HTMLElement | null>): number {
  const [wide, setWide] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => setWide(Math.round(entry.contentRect.width)));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [ref]);
  return wide;
}

/** True once an element has come close to the window, and from then on. */
export function useNear(ref: RefObject<HTMLElement | null>, margin = "400px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNear(true);
      },
      { rootMargin: margin },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [ref, margin, near]);
  return near;
}
