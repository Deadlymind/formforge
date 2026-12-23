"use client";
import { useEffect } from "react";
import { noteWork, welcomeAgain } from "@/lib/returning";

/** `known` once it is clear what the page shows, and `own` if that is the visitor's own work. */
export function useReturning(tool: Parameters<typeof noteWork>[0], known: boolean, own: boolean): void {
  useEffect(() => {
    if (!known) return;
    noteWork(tool, own);
    welcomeAgain();
  }, [tool, known, own]);
}
