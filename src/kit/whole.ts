"use client";
// Words in one piece. In other languages a headline can have a word that is longer than the line of a small phone:
// "Confidentiality" has 15 letters, in Russian it has 18. Browsers then break it anywhere, and most of them without
// a hyphen. Here such a headline becomes smaller instead, just so that its longest word fits.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLocale } from "../use-locale";

/** Wider pages have room. Their headlines are looked at one by one. */
const small = 520;
/** Smaller than this part of its size a headline does not become. Then a long word has to break after all. */
const least = 0.55;
const all = "h1, h2, h3, h4";
const theirs = "[data-user-content], [contenteditable], [data-export], [data-preview], [translate=no]:not(html), svg";

/** How large a headline may be: its size now, the room for it, and the width of what is in it. */
export function sizeFor(size: number, room: number, width: number): number {
  if (!(room > 0) || width <= room + 0.5) return size;
  return Math.max(Math.floor((size * room * 10) / width) / 10, Math.ceil(size * least * 10) / 10);
}

function fit(language: string): void {
  const page = document.documentElement;
  for (const head of document.querySelectorAll<HTMLElement>("[data-fit]")) {
    head.style.removeProperty("--fit");
    delete head.dataset.fit;
  }
  if (window.innerWidth > small || language === "en") return;
  // What already sticks out, such as a name in one line that ends in dots, is meant to.
  const heads = [...document.querySelectorAll<HTMLElement>(all)].filter((head) => head.clientWidth > 2 && head.scrollWidth <= head.clientWidth + 1 && !head.closest(theirs));
  // A second look is for headlines whose own width depends on their size.
  for (let look = 0, open = heads; look < 3 && open.length; look++) {
    const rooms = open.map((head) => head.clientWidth);
    // While this mark is there, words do not break, and stick out where they are too long: see kit.css.
    page.dataset.whole = "";
    const found = open.map((head) => ({ head, size: Number.parseFloat(getComputedStyle(head).fontSize), width: Math.max(head.scrollWidth, head.clientWidth) }));
    delete page.dataset.whole;
    open = found.flatMap(({ head, size, width }, i) => {
      const next = sizeFor(size, rooms[i], width);
      if (next >= size) return [];
      head.style.setProperty("--fit", `${next}px`);
      head.dataset.fit = "";
      return [head];
    });
  }
}

/** Mounted once, by <Kit>. */
export function useWholeWords(): void {
  const language = useLocale();
  const at = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language or page has other headlines
  useEffect(() => {
    let frame = 0;
    let width = window.innerWidth;
    let gone = false;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(language));
    };
    const turned = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      soon();
    };
    // Now, before the words are drawn for the first time, and again with the right letters.
    fit(language);
    soon();
    void document.fonts?.ready.then(() => gone || soon());
    window.addEventListener("resize", turned);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", turned);
    };
  }, [language, at]);
}
