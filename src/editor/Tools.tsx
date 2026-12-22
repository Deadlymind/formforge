"use client";
// What can be put on a page. Pick one, then draw it. The last one looks for
// places by itself.
import { ScanSearch } from "lucide-react";
import { type Kind, kinds } from "@/engine/model";
import { t } from "@/i18n";
import { kindLook } from "./kinds";

type Props = {
  tool: Kind | null;
  pick: (kind: Kind | null) => void;
  /** Without a pointer there is nothing to draw with, so the field goes where there is room. */
  add: (kind: Kind) => void;
  look: () => void;
  looking: boolean;
  disabled: boolean;
};
export function KindTools({ tool, pick, add, look, looking, disabled }: Props) {
  return (
    <fieldset className="kind-tools" disabled={disabled}>
      <legend className="unseen">Add a field</legend>
      {kinds.map((kind) => {
        const { icon: Icon, title } = kindLook[kind];
        return (
          <button key={kind} type="button" aria-pressed={tool === kind} onClick={(event) => (event.detail === 0 ? add(kind) : pick(tool === kind ? null : kind))}>
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{t(title)}</span>
          </button>
        );
      })}
      <button type="button" className="kind-find" disabled={looking} onClick={look}>
        <ScanSearch size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>Find the boxes</span>
      </button>
    </fieldset>
  );
}
