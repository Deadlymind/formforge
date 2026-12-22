"use client";
// All fields in the order in which the Tab key visits them. Dragging a field
// here, or Alt with the arrow keys, changes that order.
import { ArrowDownNarrowWide, GripVertical } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { type Control, countFields, isField, numbered, reorder } from "@/engine/model";
import { plural, t } from "@/i18n";
import { ownTouch } from "@/ui/touch";
import { kindLook } from "./kinds";

type Props = {
  controls: readonly Control[];
  pages: number;
  page: number;
  chosen: readonly number[];
  choose: (ids: number[]) => void;
  goTo: (page: number) => void;
  change: (controls: Control[]) => void;
  sort: () => void;
};
type Drop = { /** The field that the dragged one will stand before, or nothing for the end of its page. */ before: number | null; ids: number[] };

const rowOf = (id: number) => `row-${id}`;
const gripRef = (grip: HTMLElement | null) => (grip ? ownTouch(grip) : undefined);

export function FieldList({ controls, pages, page, chosen, choose, goTo, change, sort }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const fields = controls.filter(isField);
  const labels = controls.filter((one) => !isField(one));
  const numbers = numbered(controls);
  /** Buttons of one question carry its number once. */
  const numberOf = ({ id, kind, name }: Control) => (kind === "Radio" && fields.find((one) => one.kind === "Radio" && one.name === name)?.id !== id ? "" : (numbers.get(id) ?? ""));
  const onPage = (index: number) => fields.filter((one) => one.page === index);

  const settle = ({ before, ids }: Drop) => {
    const first = controls.find((one) => one.id === ids[0]);
    if (!first) return;
    // The end of a page is the place before the first field of the next one.
    const target = before ?? controls.find((one) => isField(one) && one.page > first.page)?.id ?? null;
    if (target !== null && ids.includes(target)) return;
    const next = reorder(controls, ids, target);
    if (next.some((one, at) => one.id !== controls[at].id)) change(next);
  };
  const drag = (event: PointerEvent, control: Control) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const ids = chosen.includes(control.id) ? fields.filter((one) => chosen.includes(one.id) && one.page === control.page).map((one) => one.id) : [control.id];
    if (!chosen.includes(control.id)) choose([control.id]);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrop({ before: control.id, ids });
  };
  const over = (event: PointerEvent, control: Control) => {
    if (!drop) return;
    const rows = onPage(control.page).filter((one) => !drop.ids.includes(one.id));
    const next = rows.find((one) => {
      const box = document.getElementById(rowOf(one.id))?.getBoundingClientRect();
      return box && event.clientY < box.top + box.height / 2;
    });
    const before = next?.id ?? null;
    if (before !== drop.before) setDrop({ ...drop, before });
    // Long lists follow the pointer to their ends.
    const frame = list.current?.getBoundingClientRect();
    if (frame && event.clientY > frame.bottom - 24) list.current?.scrollBy(0, 12);
    if (frame && event.clientY < frame.top + 24) list.current?.scrollBy(0, -12);
  };
  const keys = (event: KeyboardEvent, control: Control) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const step = event.key === "ArrowUp" ? -1 : 1;
    const at = fields.indexOf(control);
    const other = fields[at + step];
    event.preventDefault();
    if (!other) return;
    if (event.altKey) {
      if (other.page !== control.page) return;
      settle({ ids: [control.id], before: step < 0 ? other.id : (onPage(control.page)[onPage(control.page).indexOf(other) + 1]?.id ?? null) });
      return;
    }
    choose(event.shiftKey ? [...new Set([...chosen, other.id])] : [other.id]);
    if (other.page !== page) goTo(other.page);
    document.getElementById(rowOf(other.id))?.querySelector("button")?.focus();
  };
  const press = (event: React.MouseEvent, control: Control) => {
    if (control.page !== page) goTo(control.page);
    if (event.ctrlKey || event.metaKey) choose(chosen.includes(control.id) ? chosen.filter((id) => id !== control.id) : [...chosen, control.id]);
    else if (event.shiftKey && chosen.length) {
      const all = isField(control) ? fields : labels;
      const from = all.findIndex((one) => one.id === chosen[0]);
      const to = all.indexOf(control);
      choose(from < 0 ? [control.id] : all.slice(Math.min(from, to), Math.max(from, to) + 1).map((one) => one.id));
    } else choose([control.id]);
  };

  const row = (control: Control) => {
    const { icon: Icon } = kindLook[control.kind];
    const isRadio = control.kind === "Radio";
    const isLabel = control.kind === "Label";
    return (
      <li key={control.id} id={rowOf(control.id)} data-chosen={chosen.includes(control.id) || undefined} data-dragged={drop?.ids.includes(control.id) || undefined} data-drop={drop?.before === control.id || undefined}>
        <button type="button" className="list-name" aria-pressed={chosen.includes(control.id)} onClick={(event) => press(event, control)} onKeyDown={(event) => (isLabel ? undefined : keys(event, control))}>
          <span className="list-number">{numberOf(control)}</span>
          <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
          <span className="list-text">
            <span dir="auto">{isLabel ? control.value : isRadio ? control.choices || t("no answer yet") : control.name || t("no name yet")}</span>
            {isRadio ? <small dir="auto">{control.name}</small> : null}
          </span>
          {control.required ? (
            <span className="list-needed" title={t("Required")}>
              *
            </span>
          ) : null}
        </button>
        {isLabel ? null : (
          <span ref={gripRef} className="list-grip" title={t("Drag to change the order")} onPointerDown={(event) => drag(event, control)} onPointerMove={(event) => over(event, control)} onPointerUp={() => {
            if (drop) settle(drop);
            setDrop(null);
          }} onPointerCancel={() => setDrop(null)}>
            <GripVertical size={17} aria-hidden="true" />
          </span>
        )}
      </li>
    );
  };

  return (
    <section className="list" aria-label={t("Fields in the order of the Tab key")}>
      <header>
        <h2>Fields</h2>
        <output data-value="" data-testid="field-count">
          {countFields(controls)}
        </output>
        <button type="button" className="icon-btn" aria-label={t("Sort into reading order")} title={t("Sort into reading order")} disabled={fields.length < 2} onClick={sort}>
          <ArrowDownNarrowWide size={18} aria-hidden="true" />
        </button>
      </header>
      <div ref={list} className="list-rows">
        {fields.length ? (
          Array.from({ length: pages }, (_, index) => index)
            .filter((index) => onPage(index).length)
            .map((index) => (
              <div key={index} data-end={(drop && drop.before === null && controls.find((one) => one.id === drop.ids[0])?.page === index) || undefined}>
                {pages > 1 ? (
                  <h3>
                    <button type="button" aria-current={index === page ? "true" : undefined} onClick={() => goTo(index)}>
                      {t("Page {number}", { number: index + 1 })}
                    </button>
                  </h3>
                ) : null}
                <ol data-user-content="">{onPage(index).map(row)}</ol>
              </div>
            ))
        ) : (
          <p className="list-empty">No fields yet. Choose a kind and draw a box on the page.</p>
        )}
        {labels.length ? (
          <details className="list-labels" open={labels.some((one) => chosen.includes(one.id)) || undefined}>
            <summary>{plural(labels.length, "{count} printed text", "{count} printed texts")}</summary>
            <ul data-user-content="">{labels.map(row)}</ul>
          </details>
        ) : null}
      </div>
    </section>
  );
}
