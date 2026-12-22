"use client";
// Makes the real PDF in the background, a moment after the last change.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Composed } from "@/engine/compose";
import type { Signature } from "@/engine/fill";
import type { Issued } from "@/engine/issue";
import { browserPen } from "@/engine/paint";
import { locale } from "@/i18n";

type Recipe = { composed: Composed; seal: Signature | undefined; title: string };
export type Made = Issued & Pick<Recipe, "composed" | "seal"> & { /** Counted in the finished file, not in the plan. */ fields: number };

async function make({ composed, seal, title }: Recipe): Promise<Made> {
  const [{ issue }, { loadPdf, readForm }] = await Promise.all([import("@/engine/issue"), import("@/engine/read")]);
  const issued = await issue(composed, seal, { pen: browserPen, title, language: locale() });
  return { ...issued, composed, seal, fields: readForm(await loadPdf(issued.bytes)).fields.length };
}

export function useIssued(composed: Composed, seal: Signature | undefined, title: string) {
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState(false);
  const running = useRef<{ recipe: Recipe; result: Promise<Made> } | null>(null);

  /** The PDF of exactly this moment. */
  const get = useCallback((): Promise<Made> => {
    const now = running.current;
    if (now && now.recipe.composed === composed && now.recipe.seal === seal && now.recipe.title === title) return now.result;
    const recipe = { composed, seal, title };
    const result = make(recipe);
    running.current = { recipe, result };
    result.catch(() => {
      if (running.current?.result === result) running.current = null;
    });
    return result;
  }, [composed, seal, title]);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      get().then(
        (result) => {
          if (!live) return;
          setMade(result);
          setFailed(false);
        },
        () => {
          if (live) setFailed(true);
        },
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [get]);

  return { made, failed, get };
}
