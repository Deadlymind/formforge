"use client";
// Words in one piece. In other languages a headline can have a word that is longer than the line of a small phone:
// "Confidentiality" has 15 letters, in Russian it has 18. Browsers then break it anywhere, and most of them without
// a hyphen. Here such a headline becomes smaller instead, just so that its longest word fits.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLocale } from "../use-locale";

/** Wider pages have room. Their headlines are looked at one by one. */
const small = 520;
/** Smaller than this part of its size a headline does not become, a very large one not smaller than 24 px. Then a long word has to break after all. */
const least = 0.55;
const large = 24;
const all = "h1, h2, h3, h4";
const theirs = "[data-user-content], [contenteditable], [data-export], [data-preview], [translate=no]:not(html), svg";

/** How large a headline may be: its size now, the room for it, the width of what is in it, and its size at first. */
export function sizeFor(size: number, room: number, width: number, first = size): number {
  if (!(room > 0) || width <= room + 0.5) return size;
  return Math.max(Math.floor((size * room * 10) / width) / 10, Math.ceil(Math.min(first * least, large) * 10) / 10);
}

/** Whether a word stands on two lines. Chinese, Japanese and Korean may break between any two signs. */
function torn(head: HTMLElement): boolean {
  const texts = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    for (const word of (text.textContent ?? "").matchAll(/[\p{L}\p{M}]{4,}/gu)) {
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word[0])) continue;
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const lines = range.getClientRects();
      if (lines.length > 1 && lines[lines.length - 1].top - lines[0].top > lines[0].height * 0.4) return true;
    }
  }
  return false;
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
  const first = new Map(heads.map((head) => [head, Number.parseFloat(getComputedStyle(head).fontSize)]));
  // More than one look: a headline's own width can depend on its size, browsers tell widths in whole pixels, and
  // letters do not shrink evenly. What is still torn becomes a little smaller again.
  for (let look = 0, open = heads; look < 6 && open.length; look++) {
    const rooms = open.map((head) => head.clientWidth);
    const broken = open.map(torn);
    // While this mark is there, words do not break, and stick out where they are too long: see kit.css.
    page.dataset.whole = "";
    const found = open.map((head) => ({ head, size: Number.parseFloat(getComputedStyle(head).fontSize), width: Math.max(head.scrollWidth, head.clientWidth) }));
    delete page.dataset.whole;
    open = found.flatMap(({ head, size, width }, i) => {
      const start = first.get(head) ?? size;
      const next = sizeFor(size, rooms[i], broken[i] ? Math.max(width, rooms[i] * 1.012) : width, start);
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
