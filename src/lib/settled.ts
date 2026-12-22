"use client";
// Undo and redo for work whose messages have an Undo button of their own.
import { useMemo } from "react";
import { type History, toast } from "@/kit";

/** Takes the message with this id away as soon as anything else changes, because its Undo would undo that instead. */
export function useSettled<T>(history: History<T>, message: string): History<T> {
  const { set, undo, redo, reset } = history;
  const acts = useMemo(() => {
    const settle =
      <Given extends unknown[]>(act: (...given: Given) => void) =>
      (...given: Given) => {
        toast.dismiss(message);
        act(...given);
      };
    return { set: settle(set), undo: settle(undo), redo: settle(redo), reset: settle(reset) };
  }, [set, undo, redo, reset, message]);
  return useMemo(() => ({ ...history, ...acts }), [history, acts]);
}
