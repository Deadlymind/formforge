"use client";
// A line to sign on: with a mouse, a finger or a pen, or by typing the name.
import { useEffect, useId, useRef, useState } from "react";
import type { Signature } from "@/engine/fill";
import { type InkPoint, outline } from "@/engine/ink";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { ownTouch } from "./touch";
import "./sign-pad.css";

type Props = {
  value: Signature | undefined;
  onChange: (value: Signature | undefined) => void;
  /** Width divided by height, about the shape of the box it will be printed in. A phone makes it taller, to give a finger room. */
  aspect: number;
  /** What the pad says to screen readers: "Your signature". */
  label: string;
  autoFocus?: boolean;
};

export function SignPad({ value, onChange, aspect, label, autoFocus }: Props) {
  useLocale();
  const id = useId();
  const [typing, setTyping] = useState(!!value && "typed" in value);
  const [live, setLive] = useState("");
  const stroke = useRef<InkPoint[]>([]);
  /** The finger or the pen that draws. A hand that touches the pad meanwhile leaves nothing on it. */
  const hand = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const [shape, setShape] = useState(aspect);
  const height = Math.round(1000 / shape);
  const path = value && "path" in value ? value.path : "";
  // A pad of another shape shows the same ink in the middle of its height.
  const drawnFor = value && "path" in value ? value.height : height;

  // The pen has to land where the ink is drawn, whatever shape the style sheet gives the pad.
  const pad = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const sheet = pad.current;
    if (!sheet || typing) return;
    const watcher = new ResizeObserver(([{ contentRect: { width, height: tall } }]) => {
      if (width && tall) setShape(width / tall);
    });
    watcher.observe(sheet);
    const letGo = ownTouch(sheet);
    return () => {
      watcher.disconnect();
      letGo();
    };
  }, [typing]);

  const wantsFocus = useRef(autoFocus);
  useEffect(() => {
    if (wantsFocus.current && typing) field.current?.focus();
    wantsFocus.current = true;
  }, [typing]);

  const pointOf = (event: PointerEvent, box: DOMRect): InkPoint => ({
    x: ((event.clientX - box.left) * 1000) / box.width,
    y: ((event.clientY - box.top) * height) / box.height - (height - drawnFor) / 2,
    t: event.timeStamp,
    ...(event.pointerType === "pen" && event.pressure ? { p: event.pressure } : {}),
  });
  const lift = (event: { pointerId: number }) => {
    if (!stroke.current.length || event.pointerId !== hand.current) return;
    const ink = outline(stroke.current);
    stroke.current = [];
    setLive("");
    onChange({ path: path + ink, height: drawnFor });
  };

  return (
    <div className="sign">
      {typing ? (
        <input
          ref={field}
          className="sign-typed"
          aria-label={label}
          value={value && "typed" in value ? value.typed : ""}
          maxLength={60}
          autoComplete="name"
          placeholder={t("Type your name")}
          onChange={(event) => onChange(event.currentTarget.value ? { typed: event.currentTarget.value } : undefined)}
          style={{ "--aspect": aspect } as React.CSSProperties}
        />
      ) : (
        <svg
          ref={pad}
          className="sign-ink"
          viewBox={`0 0 1000 ${height}`}
          role="img"
          aria-label={path ? t("{label}: signed", { label }) : t("{label}: empty", { label })}
          style={{ "--aspect": aspect } as React.CSSProperties}
          onPointerDown={(event) => {
            if (event.button !== 0 || stroke.current.length) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            hand.current = event.pointerId;
            stroke.current = [pointOf(event.nativeEvent, event.currentTarget.getBoundingClientRect())];
            setLive(outline(stroke.current));
          }}
          onPointerMove={(event) => {
            if (!stroke.current.length || event.pointerId !== hand.current) return;
            const box = event.currentTarget.getBoundingClientRect();
            const steps = event.nativeEvent.getCoalescedEvents?.() ?? [];
            for (const step of steps.length ? steps : [event.nativeEvent]) stroke.current.push(pointOf(step, box));
            setLive(outline(stroke.current));
          }}
          onPointerUp={lift}
          onPointerCancel={lift}
        >
          <g transform={`translate(0 ${(height - drawnFor) / 2})`}>
            <path d={path + live} />
          </g>
        </svg>
      )}
      <div className="sign-tools">
        <button type="button" className="link" aria-describedby={`${id}-how`} onClick={() => {
          onChange(undefined);
          setTyping(!typing);
        }}>
          {typing ? t("Draw it instead") : t("Type it instead")}
        </button>
        {value ? (
          <button type="button" className="link" onClick={() => onChange(undefined)}>
            Clear
          </button>
        ) : null}
        <span id={`${id}-how`} className="unseen">
          The name is written in typewriter letters.
        </span>
      </div>
    </div>
  );
}
