"use client";
// A form as a drawing, laid out by the same code that writes the PDF: the same
// places, the same line breaks and letters of the same width.
import { useMemo } from "react";
import { type Composed, compose, type Plan } from "@/engine/compose";
import type { Signature } from "@/engine/fill";
import { inkIn } from "@/engine/ink";
import type { Control } from "@/engine/model";
import { stacks } from "@/engine/paint";
import { isRightToLeft, leading, type Measure, wrap } from "@/engine/text";
import "./paper.css";

export type PaperAnswers = Readonly<Record<string, string>>;
type Props = {
  composed: Composed;
  measure: Measure;
  /** Who signed at the foot of the page. */
  seal?: Signature;
  /** What has been filled in, by the name of the field. */
  answers?: PaperAnswers;
  signature?: Signature;
  /** What it shows, in words. Empty where the page only stands for something that is named beside it. */
  label: string;
};

/** A drawn or typed signature inside a box, the way the PDF gets it. */
function Ink({ box, signature }: { box: { x: number; y: number; w: number; h: number }; signature: Signature }) {
  if ("path" in signature) {
    const { x, y, scale } = inkIn(box, signature.path);
    return <path className="paper-ink" d={signature.path} transform={`translate(${x} ${y}) scale(${scale})`} />;
  }
  const size = Math.min(22, box.h * 0.6, (box.w * 0.92) / Math.max(1, signature.typed.length * 0.6));
  return (
    <text className="paper-ink paper-ink-typed" x={box.x + box.w * 0.04} y={box.y + box.h / 2 + size * 0.28} fontSize={size}>
      {signature.typed}
    </text>
  );
}

/** Things keep their identity when the page is laid out again, so that they slide to their new places. */
function named(controls: readonly Control[]): { key: string; control: Control }[] {
  const seen = new Map<string, number>();
  return controls.map((control) => {
    const base = `${control.kind} ${control.name || control.value} ${control.choices}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: `${base} ${count}`, control };
  });
}

export function Paper({ composed, measure, seal, answers, signature, label }: Props) {
  const { width, height, controls, bars } = composed;
  return (
    <svg className="paper" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} aria-hidden={!label} data-user-content="">
      {bars.map((bar, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the rules of a page have no other name
        <rect key={at} className={bar.faint ? "paper-rule paper-rule-faint" : "paper-rule"} width={bar.w} height={bar.h} style={{ transform: `translate(${bar.x}px, ${bar.y}px)` }} />
      ))}
      {named(controls).map(({ key, control }) => {
        const x = (control.x * width) / 100;
        const y = (control.y * height) / 100;
        const w = (control.w * width) / 100;
        const h = (control.h * height) / 100;
        const place = { transform: `translate(${x}px, ${y}px)` };
        if (control.kind === "Label") {
          const size = control.font;
          return (
            <g key={key} className="paper-part" style={place}>
              <text fontSize={size} fontWeight={control.bold ? 700 : 400} fontFamily={stacks[control.typeface]} textAnchor={control.align === "right" ? "end" : "start"} direction="ltr">
                {wrap(control.value, w + 0.5, (line) => measure(line, size, control.typeface, control.bold)).map((line, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines of one text
                  <tspan key={at} x={control.align === "right" ? w : 0} y={(at * leading + 0.97) * size}>
                    {/* Marks that keep a line in its own direction. */}
                    {isRightToLeft(line) ? `\u2067${line}\u2069` : line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        }
        const answer = answers?.[control.name] ?? "";
        const ticked = control.kind === "Radio" ? answer === control.choices : control.kind === "Checkbox" && answer !== "";
        return (
          <g key={key} className="paper-part" style={place}>
            {control.kind === "Radio" ? <circle className="paper-field" cx={w / 2} cy={h / 2} r={w / 2 - 0.4} /> : <rect className="paper-field" x={0.4} y={0.4} width={w - 0.8} height={h - 0.8} />}
            {ticked ? control.kind === "Radio" ? <circle className="paper-answer" cx={w / 2} cy={h / 2} r={w * 0.27} /> : <path className="paper-tick" d={`M${w * 0.2} ${h * 0.2}L${w * 0.8} ${h * 0.8}M${w * 0.8} ${h * 0.2}L${w * 0.2} ${h * 0.8}`} /> : null}
            {control.kind === "Signature" && signature ? <Ink box={{ x: 0, y: 0, w, h }} signature={signature} /> : null}
            {answer && ["Text", "Paragraph"].includes(control.kind) ? (
              <text className="paper-answer" fontSize={control.font} fontFamily={stacks.Courier}>
                {(control.kind === "Text" ? [answer] : wrap(answer, w - 8, (line) => measure(line, control.font, "Courier"))).map((line, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines of one text
                  <tspan key={at} x={5} y={control.kind === "Text" ? h / 2 + control.font * 0.36 : control.font * (1.27 + at * 1.23)}>
                    {line}
                  </tspan>
                ))}
              </text>
            ) : null}
          </g>
        );
      })}
      {seal ? <Ink box={composed.seal} signature={seal} /> : null}
    </svg>
  );
}

/** Lays a plan out, again only when something about it changes. */
export function useComposed(plan: Plan, words: Parameters<typeof compose>[1], measure: Measure, rtl: boolean): Composed {
  const key = JSON.stringify([plan, words, rtl]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key says it all
  return useMemo(() => compose(plan, words, measure, rtl), [key, measure]);
}
