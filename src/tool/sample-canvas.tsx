"use client";

import { useEffect, useRef } from "react";
import { rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { paintSample } from "./sample";

export function SampleCover({ alt }: { alt: string }) {
  const lang = useLocale();
  if (lang !== "en") return <SampleCanvas page={0} cover />;
  return (
    <img src="/example.jpg" alt={alt} width="1024" height="620" fetchPriority="high" />
  );
}

export function SampleCanvas({ page, cover = false }: { page: number; cover?: boolean }) {
  const lang = useLocale();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    paintSample(canvas, page, { lang, rtl: rtl(), word: t }, cover);
    canvas.dataset.ready = "true";
  }, [lang, page, cover]);
  return (
    <canvas
      ref={ref}
      role="img"
      translate="no"
      width={612}
      height={792}
      aria-label={cover ? t("Workshop registration") : t("Page {number}", { number: page + 1 })}
    />
  );
}
