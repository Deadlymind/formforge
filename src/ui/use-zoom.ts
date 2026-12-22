"use client";
// Zooming with two fingers, or with the wheel and Ctrl held down. The point
// under the pointer stays where it is.
import { useEffect, useRef } from "react";

export const lowest = 50;
export const highest = 250;
export const steps = [50, 75, 100, 125, 150, 200, 250] as const;
/** Pixels for every point of a page that is shown in its real size. */
export const real = 4 / 3;
const limit = (zoom: number) => Math.max(lowest, Math.min(highest, zoom));

/** `pages` finds the pages inside the element. `zoom` is in percent. `set` gets the new one. */
export function useZoom(element: HTMLElement | null, pages: string, zoom: number, set: (zoom: number) => void): void {
  const present = useRef({ zoom, set });
  useEffect(() => {
    present.current = { zoom, set };
  });
  useEffect(() => {
    if (!element) return;
    let start: { zoom: number; apart: number } | null = null;
    const zoomTo = (next: number, x: number, y: number) => {
      const before = present.current.zoom;
      const after = limit(next);
      if (Math.abs(after - before) < 0.5) return;
      const all = [...element.querySelectorAll(pages)];
      const page = all.find((one) => one.getBoundingClientRect().bottom >= y) ?? all.at(-1);
      const box = page?.getBoundingClientRect();
      present.current.set(after);
      if (!page || !box) return;
      const share = { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
      requestAnimationFrame(() => {
        const now = page.getBoundingClientRect();
        element.scrollBy(now.left + share.x * now.width - x, now.top + share.y * now.height - y);
      });
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(present.current.zoom * Math.exp(-event.deltaY / 400), event.clientX, event.clientY);
    };
    const apart = ({ touches }: TouchEvent) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const down = (event: TouchEvent) => {
      start = event.touches.length === 2 ? { zoom: present.current.zoom, apart: apart(event) } : null;
    };
    const pinch = (event: TouchEvent) => {
      if (!start || event.touches.length !== 2) return;
      event.preventDefault();
      const [a, b] = event.touches;
      zoomTo((start.zoom * apart(event)) / Math.max(1, start.apart), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    };
    const up = () => {
      start = null;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("touchstart", down, { passive: true });
    element.addEventListener("touchmove", pinch, { passive: false });
    element.addEventListener("touchend", up);
    return () => {
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("touchstart", down);
      element.removeEventListener("touchmove", pinch);
      element.removeEventListener("touchend", up);
    };
  }, [element, pages]);
}
