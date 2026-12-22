"use client";
// The PDF under someone's work is large and never changes, while the work on it
// is written at every pause. So the PDF is stored once, beside the work, and
// goes when no work names it any more.
import { useEffect, useState } from "react";
import { readKey, writeKey } from "@/kit";
import { asideOf } from "@/kit/keep";

export type Place = "editor" | "fill";
export type Stored = { id: string; name: string; bytes: Uint8Array; /** Made up, for a first look, in this language. */ example?: string };
/** The files that a page keeps, and since when. There are two when two tabs have different work. */
export type Drawer = { at: number; file: Stored }[];
type Work = { value?: { id?: string } };

export const drawerOf = (place: Place): string => `${place}-file`;
/** The work on a file is written seconds after the file at the latest. Until then nothing names it. */
const fresh = 10_000;

/** One tab at a time, because each of them puts its file into the same drawer. */
const alone = (name: string, act: () => Promise<void>): Promise<void> => (navigator.locks ? navigator.locks.request(name, act) : act());

const keepFile = (place: Place, file: Stored): Promise<void> =>
  alone(drawerOf(place), async () => {
    const [drawer = [], ...works] = await Promise.all([readKey<Drawer>(drawerOf(place)), readKey<Work>(place), readKey<Work>(asideOf(place))]);
    if (drawer.some((one) => one.file.id === file.id)) return;
    const named = works.map((one) => one?.value?.id);
    const now = Date.now();
    await writeKey(drawerOf(place), [...drawer.filter((one) => named.includes(one.file.id) || now - one.at < fresh), { at: now, file }]);
  });

export async function fileOf(place: Place, id: string): Promise<Stored | undefined> {
  const drawer = await readKey<Drawer>(drawerOf(place)).catch(() => undefined);
  return drawer?.find((one) => one.file.id === id)?.file;
}

/** Keeps the file that someone works on, and says whether this browser refuses to. */
export function useFile(place: Place, file: Stored | null): boolean {
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (!file) return;
    let looked = 0;
    const keep = () => {
      const now = Date.now();
      if (now - looked < 1000) return;
      looked = now;
      keepFile(place, file).then(
        () => setRefused(false),
        () => setRefused(true),
      );
    };
    // Another tab may have cleared it away while this one was in the background.
    const back = () => {
      if (document.visibilityState === "visible") keep();
    };
    keep();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [place, file]);
  return refused;
}
