// Looks for lines and boxes in a scan, away from the page, so that it never stutters.
import { readPixels, type Scan } from "./pixels";

export type Job = { id: number; data: Uint8ClampedArray; width: number; height: number; pointsWide: number };
export type Answer = { id: number; scan?: Scan };

self.onmessage = ({ data: { id, pointsWide, ...picture } }: MessageEvent<Job>) => {
  let answer: Answer = { id };
  try {
    answer = { id, scan: readPixels(picture, pointsWide) };
  } catch {
    // Without a scan in the answer, the page says that it did not work.
  }
  self.postMessage(answer);
};
