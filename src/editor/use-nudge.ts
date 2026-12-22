"use client";
// Arrow keys move the chosen fields by a point, with Shift by ten. With Alt
// they pull at the lower right corner instead.
import { useEffect, useRef } from "react";

const ways: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function useNudge(on: boolean, nudge: (dx: number, dy: number, size: boolean) => void): void {
  const present = useRef(nudge);
  useEffect(() => {
    present.current = nudge;
  });
  useEffect(() => {
    if (!on) return;
    const press = (event: KeyboardEvent) => {
      const way = ways[event.key];
      if (!way || event.ctrlKey || event.metaKey || event.isComposing || document.querySelector("dialog:modal, :popover-open")) return;
      // Boxes to write in, round buttons and the list have their own use for these keys.
      if (event.target instanceof Element && event.target.closest("input, select, textarea, .list")) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      present.current(way[0] * step, way[1] * step, event.altKey);
    };
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  }, [on]);
}

/** Enter and Escape in a box of the slip give the keys back to the field on the page. */
export function useWayBack(from: string, to: () => HTMLElement | null): void {
  const present = useRef(to);
  useEffect(() => {
    present.current = to;
  });
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const { target, key } = event;
      if (!(target instanceof HTMLElement) || event.isComposing || !target.closest(from)) return;
      if (key !== "Escape" && !(key === "Enter" && target instanceof HTMLInputElement && !["checkbox", "radio"].includes(target.type))) return;
      const field = present.current();
      if (!field) return;
      event.preventDefault();
      field.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  }, [from]);
}
