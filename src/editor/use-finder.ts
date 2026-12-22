"use client";
// Looks for places to fill in, page after page, and keeps what it saw until
// another PDF is opened. A place counts as open while no field lies on it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shared } from "@/engine/find/marks";
import type { Found } from "@/engine/find/suggest";
import type { Control } from "@/engine/model";
import type { Base } from "./project";

export type Sketch = Found & { key: string; page: number };
export type Finder = {
  /** Places without a field, on all pages. */
  open: Sketch[];
  /** How far the search has come, or nothing when it rests. */
  busy: { done: number; total: number } | null;
  /** Whether this PDF has been searched, and how many places there were. */
  looked: boolean;
  seen: number;
  look: () => void;
  forget: () => void;
};

const covers = (control: Control, one: Sketch) => control.page === one.page && shared(control, one) > 0.45;

export function useFinder(base: Base | null, controls: readonly Control[], onFail: () => void): Finder {
  const [found, setFound] = useState<{ of: Base; list: Sketch[] } | null>(null);
  const [busy, setBusy] = useState<Finder["busy"]>(null);
  const run = useRef(0);
  const present = useRef({ base, onFail });
  useEffect(() => {
    present.current = { base, onFail };
  });

  const look = useCallback(async () => {
    const { base: of } = present.current;
    if (!of) return;
    run.current += 1;
    const mine = run.current;
    const total = of.pages.length;
    setBusy({ done: 0, total });
    try {
      const { findFields } = await import("@/lib/finder");
      const { readForm, loadPdf } = await import("@/engine/read");
      // Places that the PDF has given a field already.
      const taken = of.kept ? readForm(await loadPdf(of.bytes)).fields.flatMap((field) => field.places) : [];
      const list: Sketch[] = [];
      for (let page = 0; page < total; page += 1) {
        const seen = await findFields(of.doc, page, taken.filter((place) => place.page === page).map((place) => place.rect));
        if (run.current !== mine) return;
        list.push(...seen.found.map((one, at) => ({ ...one, page, key: `${page}-${at}` })));
        setFound({ of, list: [...list] });
        setBusy({ done: page + 1, total });
      }
    } catch {
      if (run.current === mine) present.current.onFail();
    } finally {
      if (run.current === mine) setBusy(null);
    }
  }, []);
  const forget = useCallback(() => {
    run.current += 1;
    setBusy(null);
    setFound((now) => (now ? { ...now, list: [] } : now));
  }, []);
  // The search belongs to one PDF. With another one it ends.
  useEffect(() => {
    if (!base) return;
    return () => {
      run.current += 1;
      setBusy(null);
    };
  }, [base]);

  const list = found && found.of === base ? found.list : null;
  const open = useMemo(() => (list ?? []).filter((one) => !controls.some((control) => covers(control, one))), [list, controls]);
  return { open, busy, looked: !!list && !busy, seen: list?.length ?? 0, look, forget };
}
