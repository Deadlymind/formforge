"use client";
// One page of a PDF as a picture, as sharp as the screen can show it.
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { drawn } from "./pdfjs";

/** The most pixels a page may have. Phones give up on larger ones. */
const mostPixels = 12_000_000;

type Props = {
  doc: PDFDocumentProxy;
  /** Counted from 0. */
  page: number;
  /** How wide the page stands on the screen. */
  width: number;
  /** Leave the form fields out, for pages that put their own in their place. */
  withoutFields?: boolean;
};
export function PdfPage({ doc, page, width, withoutFields = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"waiting" | "ready" | "failed">("waiting");
  const shown = useRef<unknown>(null);

  useEffect(() => {
    if (width < 1) return;
    let live = true;
    let task: RenderTask | undefined;
    const same = shown.current === doc;
    if (!same) setState("waiting");
    const draw = async () => {
      try {
        const source = await doc.getPage(page + 1);
        if (!live) return;
        const natural = source.getViewport({ scale: 1 });
        const wish = (width * Math.min(3, window.devicePixelRatio || 1)) / natural.width;
        const most = Math.sqrt(mostPixels / (natural.width * natural.height));
        const viewport = source.getViewport({ scale: Math.max(0.05, Math.min(wish, most, 8000 / Math.max(natural.width, natural.height))) });
        // Drawn out of sight, so that the old picture stays until the new one is done.
        const sheet = document.createElement("canvas");
        sheet.width = Math.max(1, Math.round(viewport.width));
        sheet.height = Math.max(1, Math.round(viewport.height));
        task = source.render({ canvas: sheet, viewport, background: "#ffffff", annotationMode: withoutFields ? drawn.exceptFields : drawn.all, annotationCanvasMap: withoutFields ? new Map() : undefined });
        await task.promise;
        const target = canvas.current;
        if (!live || !target) return;
        target.width = sheet.width;
        target.height = sheet.height;
        target.getContext("2d")?.drawImage(sheet, 0, 0);
        sheet.width = 0;
        shown.current = doc;
        setState("ready");
      } catch (error) {
        if (live && !(error instanceof Error && error.name === "RenderingCancelledException")) setState("failed");
      }
    };
    // While someone zooms, the old picture is stretched and the new one waits.
    const timer = setTimeout(() => void draw(), same ? 160 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [doc, page, width, withoutFields]);

  return (
    <>
      <canvas ref={canvas} className="pdf-page" role="img" aria-label={t("Page {number}", { number: page + 1 })} translate="no" data-ready={state === "ready"} />
      {state === "failed" ? (
        <p className="pdf-page-note" role="alert">
          Could not render this page. Try a different PDF.
        </p>
      ) : null}
    </>
  );
}
