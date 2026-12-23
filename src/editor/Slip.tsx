"use client";
// The slip beside the page: everything about the chosen field, as a small form of its own.
import {
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Bold,
  Copy,
  type LucideIcon,
  MoveHorizontal,
  MoveVertical,
  Plus,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  X,
} from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useState } from "react";
import { type Align, type Alignment, choicesOf, type Control, countFields, display, fieldKinds, type Geometry, holdsText, isField, isTick, type Kind, numbered, type Problem, type Rect, smallest, toPercent, toPoints, type Typeface, typefaces } from "@/engine/model";
import { plural, t } from "@/i18n";
import { Growing } from "@/ui/Growing";
import { kindLook } from "./kinds";

/** Arrow keys move between round buttons here, and must not move the field on the page. */
const keepArrows = (event: KeyboardEvent) => {
  if (event.key.startsWith("Arrow")) event.stopPropagation();
};

type NumberProps = { label: string; value: number; min: number; max: number; step?: number; /** What it means when the field is left empty, if it may be. The number is 0 then. */ blank?: string; set: (value: number) => void };
/** A number that may be half typed. It counts once it is one, and is put right when the field is left. */
function NumberCell({ label, value, min, max, step = 1, blank, set }: NumberProps) {
  const shown = blank && !value ? "" : String(Math.round(value * 10) / 10);
  const [text, setText] = useState(shown);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    if (!writing) setText(shown);
  }, [shown, writing]);
  const good = (one: string) => {
    const number = Number(one.replace(",", "."));
    return one.trim() !== "" && Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : null;
  };
  return (
    <label className="cell">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text}
        placeholder={blank}
        onFocus={() => setWriting(true)}
        onBlur={() => {
          setWriting(false);
          setText(shown);
        }}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setText(next);
          const number = Number(next.replace(",", "."));
          if (blank && next.trim() === "") set(0);
          else if (next.trim() !== "" && Number.isFinite(number) && number >= min && number <= max) set(number);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const next = good(String((good(text) ?? value) + (event.key === "ArrowUp" ? 1 : -1) * step * (event.shiftKey ? 10 : 1)));
          if (next === null) return;
          setText(String(Math.round(next * 10) / 10));
          set(next);
        }}
      />
    </label>
  );
}

function Tick({ checked, set, children, disabled }: { checked: boolean; set: (checked: boolean) => void; children: string; disabled?: boolean }) {
  return (
    <label className="tick">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => set(event.currentTarget.checked)} />
      <span>{children}</span>
    </label>
  );
}

const aligns: { id: Align; icon: LucideIcon; title: string }[] = [
  { id: "left", icon: TextAlignStart, title: "Left" },
  { id: "center", icon: TextAlignCenter, title: "Center" },
  { id: "right", icon: TextAlignEnd, title: "Right" },
];
const arrangements: { id: Alignment; icon: LucideIcon; title: string }[] = [
  { id: "left", icon: AlignStartVertical, title: "Line up on the left" },
  { id: "right", icon: AlignEndVertical, title: "Line up on the right" },
  { id: "top", icon: AlignStartHorizontal, title: "Line up at the top" },
  { id: "bottom", icon: AlignEndHorizontal, title: "Line up at the bottom" },
  { id: "width", icon: MoveHorizontal, title: "Make as wide as the first" },
  { id: "height", icon: MoveVertical, title: "Make as tall as the first" },
  { id: "columns", icon: AlignHorizontalDistributeCenter, title: "Even gaps across" },
  { id: "rows", icon: AlignVerticalDistributeCenter, title: "Even gaps down" },
];

export type SlipProps = {
  controls: readonly Control[];
  chosen: readonly Control[];
  pages: readonly Geometry[];
  problem: Problem | null;
  /** Changes some fields. Changes with the same label in quick succession are one step to undo. */
  edit: (ids: readonly number[], change: (control: Control) => Control, label?: string) => void;
  choose: (ids: number[]) => void;
  arrange: (how: Alignment) => void;
  duplicate: () => void;
  remove: (ids?: readonly number[]) => void;
  addButton: (button: Control) => void;
  toPage: (page: number, copy: boolean) => void;
  setKind: (kind: Kind) => void;
  /** Fields of the PDF that stay as they are. */
  kept: number;
};

function Question({ control, controls, edit, addButton, remove, choose }: Pick<SlipProps, "controls" | "edit" | "addButton" | "remove" | "choose"> & { control: Control }) {
  const group = controls.filter((one) => one.kind === "Radio" && one.name === control.name);
  const ids = group.map((one) => one.id);
  const start = useId();
  return (
    <fieldset className="slip-row" onKeyDown={keepArrows}>
      <legend>Its answers</legend>
      <ul className="slip-answers">
        {group.map((one) => (
          <li key={one.id} data-chosen={one.id === control.id || undefined}>
            <input
              type="radio"
              name={start}
              checked={one.value !== ""}
              aria-label={t("Start with {answer}", { answer: one.choices })}
              title={t("Start with {answer}", { answer: one.choices })}
              onChange={() => edit(ids, (each) => ({ ...each, value: each.id === one.id ? "checked" : "" }))}
              onClick={() => (one.value ? edit(ids, (each) => ({ ...each, value: "" })) : undefined)}
            />
            <input className="slip-answer" value={one.choices} maxLength={120} dir="auto" aria-label={t("Answer {number}", { number: group.indexOf(one) + 1 })} data-user-content="" onFocus={() => (one.id === control.id ? undefined : choose([one.id]))} onChange={(event) => {
              const choices = event.currentTarget.value;
              edit([one.id], (each) => ({ ...each, choices }), `choices-${one.id}`);
            }} />
            <button type="button" className="icon-btn" aria-label={t("Remove {name}", { name: one.choices })} disabled={group.length < 2} onClick={() => remove([one.id])}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-small" onClick={() => addButton(control)}>
        <Plus size={17} aria-hidden="true" />
        Add an answer
      </button>
    </fieldset>
  );
}

function Place({ control, g, edit }: { control: Control; g: Geometry; edit: SlipProps["edit"] }) {
  const size = display(g);
  const box = toPoints(control, g);
  const set = (part: Partial<Rect>) => edit([control.id], (one) => ({ ...one, ...toPercent({ ...toPoints(one, g), ...part }, g) }), `place-${control.id}-${Object.keys(part).join("")}`);
  return (
    <fieldset className="slip-row">
      <legend>Position and size in points</legend>
      <div className="slip-four">
        <NumberCell label={t("From the left")} value={box.x} min={0} max={size.width - box.w} set={(x) => set({ x })} />
        <NumberCell label={t("From the top")} value={box.y} min={0} max={size.height - box.h} set={(y) => set({ y })} />
        <NumberCell label={t("Width")} value={box.w} min={smallest} max={size.width - box.x} set={(w) => set(isTick(control) ? { w, h: Math.min(w, size.height - box.y) } : { w })} />
        <NumberCell label={t("Height")} value={box.h} min={smallest} max={size.height - box.y} set={(h) => set(isTick(control) ? { h, w: Math.min(h, size.width - box.x) } : { h })} />
      </div>
    </fieldset>
  );
}

function Lettering({ control, edit }: { control: Control; edit: SlipProps["edit"] }) {
  const { id } = control;
  return (
    <fieldset className="slip-row" onKeyDown={keepArrows}>
      <legend>Lettering</legend>
      <div className="slip-pair slip-letters">
        <NumberCell label={t("Text size")} value={control.font} min={6} max={control.kind === "Label" ? 72 : 36} blank={control.kind === "Label" ? undefined : t("fits the box")} set={(font) => edit([id], (one) => ({ ...one, font }), `font-${id}`)} />
        <label className="cell">
          <span>Typeface</span>
          <select value={control.typeface} translate="no" onChange={(event) => {
            const typeface = event.currentTarget.value as Typeface;
            edit([id], (one) => ({ ...one, typeface }));
          }}>
            {typefaces.map((one) => (
              <option key={one}>{one}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="slip-aligns">
        {control.kind === "Dropdown"
          ? null
          : aligns.map(({ id: align, icon: Icon, title }) => (
              <button key={align} type="button" aria-pressed={control.align === align} aria-label={t(title)} title={t(title)} onClick={() => edit([id], (one) => ({ ...one, align }))}>
                <Icon size={18} aria-hidden="true" />
              </button>
            ))}
        {control.kind === "Label" ? (
          <button type="button" aria-pressed={!!control.bold} aria-label={t("Bold")} title={t("Bold")} onClick={() => edit([id], (one) => ({ ...one, bold: !one.bold }))}>
            <Bold size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}

/** What stands in the field before anybody has filled it in, and how much fits. */
function Contents({ control, edit }: { control: Control; edit: SlipProps["edit"] }) {
  const { id, kind, value, choices, limit, comb } = control;
  const set = (part: Partial<Control>, label?: string) => edit([id], (one) => ({ ...one, ...part }), label);
  if (kind === "Dropdown") {
    const list = choicesOf(choices);
    return (
      <div className="slip-row">
        <label className="cell">
          <span>Choices, one on each line</span>
          <textarea rows={Math.min(8, Math.max(3, choices.split("\n").length))} value={choices} dir="auto" data-user-content="" onChange={(event) => set({ choices: event.currentTarget.value }, `choices-${id}`)} />
        </label>
        <label className="cell">
          <span>Initial choice</span>
          <select value={list.includes(value) ? value : ""} data-user-content="" onChange={(event) => set({ value: event.currentTarget.value })}>
            <option value="">{t("None")}</option>
            {list.map((one) => (
              <option key={one}>{one}</option>
            ))}
          </select>
        </label>
      </div>
    );
  }
  if (kind === "Checkbox") {
    return (
      <div className="slip-row">
        <Tick checked={value !== ""} set={(on) => set({ value: on ? "checked" : "" })}>
          Checked by default
        </Tick>
      </div>
    );
  }
  if (!holdsText(control)) return null;
  return (
    <div className="slip-row">
      <label className="cell">
        <span>Initial text</span>
        {kind === "Paragraph" ? (
          <textarea rows={3} value={value} maxLength={4000} dir={value ? "auto" : undefined} data-user-content="" placeholder={t("Leave blank for the recipient")} onChange={(event) => set({ value: event.currentTarget.value }, `value-${id}`)} />
        ) : (
          <input value={value} maxLength={2000} dir={value ? "auto" : undefined} data-user-content="" placeholder={t("Leave blank for the recipient")} onChange={(event) => set({ value: event.currentTarget.value }, `value-${id}`)} />
        )}
      </label>
      <label className="cell">
        <span>Character limit</span>
        <input
          inputMode="numeric"
          value={limit ?? ""}
          placeholder={t("No limit")}
          onChange={(event) => {
            const digits = event.currentTarget.value.replace(/\D/g, "").slice(0, 5);
            const most = digits ? Math.min(32767, Number(digits)) : 0;
            set(most ? { limit: most } : { limit: undefined, comb: false }, `limit-${id}`);
          }}
        />
      </label>
      {kind === "Text" ? (
        <Tick checked={!!comb} set={(on) => set(on ? { comb: true, limit: limit ?? 6 } : { comb: false })}>
          One box for each character
        </Tick>
      ) : null}
    </div>
  );
}

function Pages({ pages, page, toPage }: { pages: number; page: number; toPage: SlipProps["toPage"] }) {
  const others = Array.from({ length: pages }, (_, at) => at).filter((at) => at !== page);
  if (!others.length) return null;
  const list = (title: string, copy: boolean) => (
    <label className="cell">
      <span>{title}</span>
      <select value="" onChange={(event) => (event.currentTarget.value ? toPage(Number(event.currentTarget.value), copy) : undefined)}>
        <option value="">…</option>
        {others.map((at) => (
          <option key={at} value={at}>
            {t("Page {number}", { number: at + 1 })}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="slip-row slip-pair">
      {list(t("Move to page"), false)}
      {list(t("Copy to page"), true)}
    </div>
  );
}

function Ends({ duplicate, remove }: Pick<SlipProps, "duplicate" | "remove">) {
  return (
    <div className="slip-row slip-pair">
      <button type="button" className="btn btn-small" onClick={duplicate}>
        <Copy size={17} aria-hidden="true" />
        Duplicate
      </button>
      <button type="button" className="btn btn-small slip-delete" onClick={() => remove()}>
        <Trash2 size={17} aria-hidden="true" />
        Delete
      </button>
    </div>
  );
}

function Head({ number, children }: { number: ReactNode; children: ReactNode }) {
  return (
    <div className="slip-head">
      <span className="slip-number" aria-hidden="true">
        {number}
      </span>
      {children}
    </div>
  );
}

export function Slip(props: SlipProps) {
  const { controls, chosen, pages, problem, edit, choose, arrange, duplicate, remove, addButton, toPage, setKind, kept } = props;
  if (!chosen.length) {
    const count = countFields(controls);
    return (
      <div className="slip">
        <Head number={count}>
          <div className="slip-title">
            <h2>{kept ? plural(count, "{count} field added", "{count} fields added") : plural(count, "{count} field on this form", "{count} fields on this form")}</h2>
          </div>
        </Head>
        <div className="slip-row">
          <p>Pick a field to set it up here. To add one, choose its kind and draw a box on the page.</p>
          {kept ? <p className="note">{plural(kept, "{count} field of the PDF itself stays as it is.", "{count} fields of the PDF itself stay as they are.")}</p> : null}
          {problem ? (
            <button type="button" className="btn btn-small" onClick={() => choose([problem.id])}>
              Show the field that is not finished
            </button>
          ) : null}
        </div>
      </div>
    );
  }
  const ids = chosen.map((one) => one.id);
  if (chosen.length > 1) {
    const real = chosen.filter(isField);
    return (
      <div className="slip">
        <Head number={chosen.length}>
          <div className="slip-title">
            <h2>{t("{count} fields chosen", { count: chosen.length })}</h2>
          </div>
        </Head>
        <fieldset className="slip-row">
          <legend>Line them up</legend>
          <div className="slip-arrange">
            {arrangements.map(({ id, icon: Icon, title }) => (
              <button key={id} type="button" className="icon-btn" aria-label={t(title)} title={t(title)} disabled={(id === "rows" || id === "columns") && chosen.length < 3} onClick={() => arrange(id)}>
                <Icon size={19} aria-hidden="true" />
              </button>
            ))}
          </div>
        </fieldset>
        {real.length ? (
          <div className="slip-row slip-ticks">
            <Tick checked={real.every((one) => one.required)} set={(required) => edit(ids, (one) => (isField(one) ? { ...one, required, readOnly: required ? false : one.readOnly } : one))}>
              Required
            </Tick>
            <Tick checked={real.every((one) => one.outline)} set={(outline) => edit(ids, (one) => (isField(one) ? { ...one, outline } : one))}>
              Border
            </Tick>
            <Tick checked={real.every((one) => one.caption)} set={(caption) => edit(ids, (one) => (isField(one) ? { ...one, caption } : one))}>
              Name printed on the page
            </Tick>
          </div>
        ) : null}
        <Pages pages={pages.length} page={chosen[0].page} toPage={toPage} />
        <Ends duplicate={duplicate} remove={remove} />
      </div>
    );
  }

  const [control] = chosen;
  const g = pages[control.page];
  if (control.kind === "Label") {
    const { icon: Icon } = kindLook.Label;
    return (
      <div className="slip">
        <Head number={<Icon size={30} strokeWidth={2.25} />}>
          <label className="cell slip-name">
            <span>Printed text</span>
            <textarea rows={2} value={control.value} maxLength={2000} dir="auto" data-user-content="" onChange={(event) => {
              const { value } = event.currentTarget;
              edit(ids, (one) => ({ ...one, value }), `value-${control.id}`);
            }} />
          </label>
        </Head>
        <Lettering control={control} edit={edit} />
        <Place control={control} g={g} edit={edit} />
        <Pages pages={pages.length} page={control.page} toPage={toPage} />
        <Ends duplicate={duplicate} remove={remove} />
      </div>
    );
  }

  // The buttons of a question share its name and most of its settings.
  const same = control.kind === "Radio" ? controls.filter((one) => one.kind === "Radio" && one.name === control.name).map((one) => one.id) : ids;
  const wrong = problem?.id === control.id ? t(problem.text, { name: problem.name }) : "";
  return (
    <div className="slip" data-testid="slip">
      <Head number={numbered(controls).get(control.id)}>
        <label className={wrong ? "cell cell-bad slip-name" : "cell slip-name"}>
          <span>{control.kind === "Radio" ? t("The question") : t("Field name")}</span>
          <Growing id="field-name" value={control.name} maxLength={90} data-user-content="" aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? "slip-wrong" : undefined} set={(name) => edit(same, (one) => ({ ...one, name }), `name-${same[0]}`)} />
        </label>
      </Head>
      {wrong ? (
        <p id="slip-wrong" className="slip-wrong" role="alert" data-user-content="">
          {wrong}
        </p>
      ) : null}
      <div className="slip-row">
        <label className="cell">
          <span>Kind of field</span>
          <select value={control.kind} onChange={(event) => setKind(event.currentTarget.value as Kind)}>
            {fieldKinds.map((kind) => (
              <option key={kind} value={kind}>
                {t(kindLook[kind].title)}
              </option>
            ))}
          </select>
        </label>
        <div className="slip-ticks">
          <Tick checked={control.required} set={(required) => edit(same, (one) => ({ ...one, required, readOnly: required ? false : one.readOnly }))}>
            Required
          </Tick>
          <Tick checked={control.readOnly} set={(readOnly) => edit(same, (one) => ({ ...one, readOnly, required: readOnly ? false : one.required }))}>
            Read only
          </Tick>
          <Tick checked={control.outline} set={(outline) => edit(same, (one) => ({ ...one, outline }))}>
            Border
          </Tick>
          <Tick checked={!!control.caption} set={(caption) => edit(same, (one) => ({ ...one, caption }))}>
            Name printed on the page
          </Tick>
        </div>
      </div>
      {control.kind === "Radio" ? <Question control={control} controls={controls} edit={edit} addButton={addButton} remove={remove} choose={choose} /> : <Contents control={control} edit={edit} />}
      {holdsText(control) || control.kind === "Dropdown" ? <Lettering control={control} edit={edit} /> : null}
      <div className="slip-row">
        <label className="cell">
          <span>Hint that shows at the field</span>
          <input value={control.tooltip ?? ""} maxLength={300} placeholder={control.name} data-user-content="" onChange={(event) => {
            const tooltip = event.currentTarget.value;
            edit(same, (one) => ({ ...one, tooltip: tooltip || undefined }), `tooltip-${same[0]}`);
          }} />
        </label>
      </div>
      <Place control={control} g={g} edit={edit} />
      <Pages pages={pages.length} page={control.page} toPage={toPage} />
      <Ends duplicate={duplicate} remove={remove} />
    </div>
  );
}
