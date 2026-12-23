// Takes work from one page of this site to another. It waits in the storage of
// this browser, and is taken out as soon as the other page has it.
import type { Control } from "@/engine/model";
import { asideOf, readKey, removeKey, writeKey } from "@/kit";
import { drawerOf } from "./files";
import { noteWork } from "./returning";

export type Work = {
  editor: { file: File } | { name: string; bytes: Uint8Array; controls: Control[] };
  collect: { files: File[] };
  fill: { file: File };
};
const key = (page: string) => `handoff-${page}`;

/** Ends when this page is on show again. The Back button may bring it back just as it was left, with its buttons at rest. */
export async function hand<P extends keyof Work>(page: P, work: Work[P]): Promise<void> {
  await writeKey(key(page), work);
  noteWork(page, true);
  location.assign(`/${page}/`);
  await new Promise<void>((next) => {
    window.addEventListener("pageshow", () => next(), { once: true });
    setTimeout(next, 10_000);
  });
}

export async function take<P extends keyof Work>(page: P): Promise<Work[P] | undefined> {
  try {
    const work = await readKey<Work[P]>(key(page));
    if (work) await removeKey(key(page));
    return work;
  } catch {
    return undefined;
  }
}

/** Everything this site keeps on the device, for the privacy page. */
export const saved: readonly string[] = [...["order", "editor", "fill", "collect"].flatMap((name) => [name, asideOf(name)]), drawerOf("editor"), drawerOf("fill"), ...["editor", "collect", "fill"].map(key)];
