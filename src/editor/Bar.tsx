"use client";
// The parts of the bar that only the editor has.
import { ChevronLeft, ChevronRight, PenLine, PencilRuler } from "lucide-react";
import { t } from "@/i18n";
import { IconButton } from "@/ui/BarParts";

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
