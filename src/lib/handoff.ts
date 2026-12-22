// Takes work from one page of this site to another. It waits in the storage of
// this browser, and is taken out as soon as the other page has it.
import type { Control } from "@/engine/model";
import { readKey, removeKey, writeKey } from "@/kit";

export type Work = {
  editor: { file: File } | { name: string; bytes: Uint8Array; controls: Control[] };
  collect: { files: File[] };
  fill: { file: File };
};
const key = (page: string) => `handoff-${page}`;

export async function hand<P extends keyof Work>(page: P, work: Work[P]): Promise<void> {
  await writeKey(key(page), work);
  location.assign(`/${page}/`);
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
export const saved = ["order", "editor-file", "editor", "fill-file", "fill", "collect", ...["editor", "collect", "fill"].map(key)] as const;
