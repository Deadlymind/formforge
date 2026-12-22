"use client";
// The parts of the bar across the top of the editor.
import { ChevronLeft, ChevronRight, Maximize, Minus, PenLine, PencilRuler, Plus, Redo2, Undo2 } from "lucide-react";
import { t } from "@/i18n";
import { highest, lowest, steps } from "./use-zoom";

type IconProps = { title: string; icon: typeof Undo2; run: () => void; disabled?: boolean };
function IconButton({ title, icon: Icon, run, disabled }: IconProps) {
  return (
    <button type="button" className="icon-btn" aria-label={title} title={title} disabled={disabled} onClick={run}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

/** Build the form, or fill it in the way others will. */
export function ViewSwitch({ trying, set, disabled }: { trying: boolean; set: (trying: boolean) => void; disabled?: boolean }) {
  return (
    <fieldset className="work-group work-switch" aria-label={t("What to do with the form")} disabled={disabled}>
      <button type="button" aria-pressed={!trying} onClick={() => set(false)}>
        <PencilRuler size={18} aria-hidden="true" />
        Build
      </button>
      <button type="button" aria-pressed={trying} onClick={() => set(true)}>
        <PenLine size={18} aria-hidden="true" />
        Fill in
      </button>
    </fieldset>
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

export function PageGroup({ page, pages, goTo }: { page: number; pages: number; goTo: (page: number) => void }) {
  if (pages < 2) return null;
  return (
    <div className="work-group page-group">
      <IconButton title={t("Previous page")} icon={ChevronLeft} run={() => goTo(page - 1)} disabled={page === 0} />
      <select value={page} aria-label={t("Page")} data-user-content="" onChange={(event) => goTo(Number(event.currentTarget.value))}>
        {Array.from({ length: pages }, (_, at) => (
          <option key={`${at + 1}`} value={at}>
            {at + 1} / {pages}
          </option>
        ))}
      </select>
      <IconButton title={t("Next page")} icon={ChevronRight} run={() => goTo(page + 1)} disabled={page === pages - 1} />
    </div>
  );
}

/** `zoom` is in percent of the real size. */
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
