"use client";
// Says whether the work is safe on this device.
import { locale, t } from "@/i18n";
import type { Draft } from "@/kit";

export type Safe = Pick<Draft, "savedAt" | "pending" | "refused">;

export function SavedNote({ draft: { savedAt, pending, refused } }: { draft: Safe }) {
  const time = savedAt && new Intl.DateTimeFormat(locale(), { timeStyle: "short" }).format(savedAt);
  if (!refused && !pending && !time) return null;
  return (
    <p className="note" data-user-content="">
      {refused ? t("This browser refuses to store anything, so download your work before you leave.") : pending || !time ? t("Saving…") : t("Kept in this browser at {time}", { time })}
    </p>
  );
}
