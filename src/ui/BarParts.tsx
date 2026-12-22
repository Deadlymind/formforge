"use client";
// What the bars of the three tools have in common.
import { Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { t } from "@/i18n";
import { highest, lowest, steps } from "./use-zoom";

type IconProps = { title: string; icon: typeof Undo2; run: () => void; disabled?: boolean };
export function IconButton({ title, icon: Icon, run, disabled }: IconProps) {
  return (
    <button type="button" className="icon-btn" aria-label={title} title={title} disabled={disabled} onClick={run}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

export function Undos({ history }: { history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean } }) {
  return (
    <div className="work-group">
      <IconButton title={t("Undo")} icon={Undo2} run={history.undo} disabled={!history.canUndo} />
      <IconButton title={t("Redo")} icon={Redo2} run={history.redo} disabled={!history.canRedo} />
    </div>
  );
}

/** `zoom` is in percent of the real size. Nothing set means that the page fits. */
export function ZoomGroup({ zoom, fits, set }: { zoom: number; fits: boolean; set: (zoom: number | null) => void }) {
  const now = Math.round(zoom);
  return (
    <div className="work-group zoom-group">
      <IconButton title={t("Zoom out")} icon={Minus} run={() => set(steps.findLast((one) => one < now) ?? lowest)} disabled={now <= lowest} />
      <output data-value="">{now}%</output>
      <IconButton title={t("Zoom in")} icon={Plus} run={() => set(steps.find((one) => one > now) ?? highest)} disabled={now >= highest} />
      <IconButton title={t("Fit")} icon={Maximize} run={() => set(null)} disabled={fits} />
    </div>
  );
}
