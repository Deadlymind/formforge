"use client";
// The line below the page: what the chosen tool wants, or what the finder saw.
import { t, plural } from "@/i18n";
import { kindLook } from "./kinds";
import type { Kind } from "@/engine/model";
import type { Finder } from "./use-finder";

type Props = {
  tool: Kind | null;
  release: () => void;
  find: Finder;
  /** Whether the places that were found are on the page. */
  looking: boolean;
  /** Whether there are fields on the form already. */
  begun: boolean;
  page: number;
  take: (page?: number) => void;
  rubOut: () => void;
};
export function Note({ tool, release, find, looking, begun, page, take, rubOut }: Props) {
  if (tool) {
    return (
      <div className="desk-note">
        <p role="status">
          <strong>{t(kindLook[tool].title)}</strong>
          <span>Draw a box on the page, or press where it should go.</span> <span className="for-keys">Hold Shift to add several.</span>
        </p>
        <button type="button" className="btn btn-small" onClick={release}>
          Put the tool away
        </button>
      </div>
    );
  }
  if (!looking) return null;
  if (find.busy) {
    const { done, total } = find.busy;
    return (
      <div className="desk-note desk-note-pencil">
        <p role="status">{t("Looking for places to fill in on page {number} of {total}", { number: Math.min(total, done + 1), total })}</p>
        <progress value={done} max={total} aria-label={t("Pages searched")} />
        <button type="button" className="btn btn-small" onClick={rubOut}>
          Stop
        </button>
      </div>
    );
  }
  const here = find.open.filter((one) => one.page === page).length;
  if (find.open.length) {
    return (
      <div className="desk-note desk-note-pencil">
        <p role="status">
          {begun
            ? plural(find.open.length, "The finder sees {count} more place to fill in.", "The finder sees {count} more places to fill in.")
            : plural(find.open.length, "The finder sees {count} place to fill in.", "The finder sees {count} places to fill in.")}
        </p>
        <button type="button" className="btn btn-small btn-main" onClick={() => take()}>
          Take them all
        </button>
        {here && here < find.open.length ? (
          <button type="button" className="btn btn-small" onClick={() => take(page)}>
            {t("Only the {count} on this page", { count: here })}
          </button>
        ) : null}
        <button type="button" className="btn btn-small" onClick={rubOut}>
          Rub them out
        </button>
      </div>
    );
  }
  if (!find.looked || find.seen) return null;
  return (
    <div className="desk-note desk-note-pencil">
      <p role="status">The finder found nothing to fill in here. Choose a kind of field and draw it on the page.</p>
      <button type="button" className="btn btn-small" onClick={rubOut}>
        Close
      </button>
    </div>
  );
}
