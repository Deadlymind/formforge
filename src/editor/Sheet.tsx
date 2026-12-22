"use client";
// The page on the desk, with its fields on it. Fields are chosen, moved, pulled
// and drawn here. Places that the finder saw lie on it in pencil.
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { captions } from "@/engine/caption";
import { type Control, display, type Geometry, isTick, type Kind, type Rect, toPercent, toPoints } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import { t } from "@/i18n";
import { PdfPage } from "@/lib/PdfPage";
import { ownTouch } from "@/ui/touch";
import { Face, textIn } from "./Face";
import { kindLook } from "./kinds";
import { around, type Guides, type Handle, handles, moved, sized, spanned } from "./snap";
import type { Base } from "./project";
import type { Sketch } from "./use-finder";

type Point = { x: number; y: number };
type Grip =
  | { kind: "move"; from: Point; boxes: ReadonlyMap<number, Rect>; whole: Rect; started: boolean; /** The field that a mere click chooses. */ click: number }
  | { kind: "size"; from: Point; id: number; box: Rect; handle: Handle; square: boolean }
  | { kind: "draw" | "choose"; from: Point; more: boolean };

/** How close edges have to come before they jump, in pixels on the screen. */
const reach = 6;
/** Below this a drag is a click with a shaky hand. */
const shaky = 4;
/** Fields that are smaller than this have one corner to pull at, or the corners would hide them. */
const small = 34;
/** On fields that are lower or narrower than this the corners would lie on each other. Two of them are enough. */
const tight = 26;

type Props = {
  base: Base;
  page: number;
  /** Pixels for every point of the page. */
  scale: number;
  /** All fields, on this page and others, with changes that are under way. */
  controls: readonly Control[];
  chosen: readonly number[];
  choose: (ids: number[]) => void;
  /** Asked for with a double click, or with a tap or Enter on a field that is chosen already. */
  open: () => void;
  tool: Kind | null;
  /** New places for some fields while they are dragged, or nothing when it ends. */
  preview: (places: ReadonlyMap<number, Rect> | null) => void;
  place: (places: ReadonlyMap<number, Rect>) => void;
  /** Draws a field: in a box, or in its usual size at a point. */
  draw: (at: Rect | Point, more: boolean) => void;
  sketches: readonly Sketch[];
  take: (sketch: Sketch) => void;
};

export const controlId = (id: number) => `control-${id}`;

export function Sheet({ base, page, scale, controls, chosen, choose, open, tool, preview, place, draw, sketches, take }: Props) {
  const g: Geometry = base.pages[page];
  const size = display(g);
  const sheet = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  const latest = useRef<ReadonlyMap<number, Rect> | null>(null);
  /** What a finger came down on: a field, or the bare page (0). */
  const tapped = useRef<number | null>(null);
  const pressed = useRef({ id: 0, at: 0 });
  const [guides, setGuides] = useState<Guides>({});
  const [frame, setFrame] = useState<Rect | null>(null);
  const here = controls.filter((one) => one.page === page);
  const only = chosen.length === 1 ? here.find((one) => one.id === chosen[0]) : undefined;

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const box = sheet.current?.getBoundingClientRect();
    return box ? { x: ((event.clientX - box.left) * size.width) / box.width, y: ((event.clientY - box.top) * size.height) / box.height } : { x: 0, y: 0 };
  };
  const end = () => {
    grip.current = null;
    latest.current = null;
    setGuides({});
    setFrame(null);
    preview(null);
  };
  // Escape lets go of a field that is being dragged, and it returns to where it was.
  const cancel = useRef(end);
  useEffect(() => {
    cancel.current = end;
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !grip.current) return;
      event.preventDefault();
      cancel.current();
    };
    // A second finger comes to zoom. Then nothing is dragged any more, or the field
    // below the first one would move along.
    const finger = (event: PointerEvent) => {
      tapped.current = null;
      if (event.isPrimary) return;
      if (grip.current) cancel.current();
      if (event.target instanceof Node && sheet.current?.contains(event.target)) event.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", finger, true);
    // While nothing is held, a finger scrolls the desk.
    const letGo = sheet.current ? ownTouch(sheet.current, () => !!grip.current) : undefined;
    return () => {
      letGo?.();
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", finger, true);
    };
  }, []);

  const hold = (event: ReactPointerEvent, next: Grip) => {
    grip.current = next;
    sheet.current?.setPointerCapture(event.pointerId);
  };
  const pressField = (event: ReactPointerEvent, control: Control) => {
    if (event.button !== 0 || tool) return;
    event.stopPropagation();
    const adding = event.shiftKey || event.ctrlKey || event.metaKey;
    if (adding) {
      choose(chosen.includes(control.id) ? chosen.filter((id) => id !== control.id) : [...chosen, control.id]);
      return;
    }
    const isChosen = chosen.includes(control.id);
    // A finger chooses a field with a tap and moves it after that, so that scrolling changes nothing.
    if (event.pointerType === "touch" && !isChosen) {
      tapped.current = control.id;
      return;
    }
    if (!isChosen) choose([control.id]);
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
    const ids = isChosen ? chosen : [control.id];
    const boxes = new Map(here.filter((one) => ids.includes(one.id)).map((one) => [one.id, toPoints(one, g)]));
    hold(event, { kind: "move", from: pointOf(event), boxes, whole: around([...boxes.values()]), started: false, click: control.id });
  };
  const pressSheet = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const more = event.shiftKey;
    if (tool) event.preventDefault();
    // Fingers scroll here. A frame around several fields is for the mouse.
    else if (event.pointerType === "touch") {
      tapped.current = 0;
      return;
    }
    hold(event, { kind: tool ? "draw" : "choose", from: pointOf(event), more });
  };
  const move = (event: ReactPointerEvent) => {
    const now = grip.current;
    if (!now) return;
    const at = pointOf(event);
    const dx = at.x - now.from.x;
    const dy = at.y - now.from.y;
    const near = event.altKey ? 0 : reach / scale;
    if (now.kind === "move") {
      if (!now.started && Math.hypot(dx, dy) * scale < shaky) return;
      now.started = true;
      const others = here.filter((one) => !now.boxes.has(one.id) && one.kind !== "Label").map((one) => toPoints(one, g));
      const step = moved(now.whole, dx, dy, size, [...others, ...sketches.map((one) => toPoints(one, g))], near);
      latest.current = new Map([...now.boxes].map(([id, box]) => [id, toPercent({ ...box, x: box.x + step.dx, y: box.y + step.dy }, g)]));
      setGuides(step.guides);
      preview(latest.current);
    } else if (now.kind === "size") {
      const others = here.filter((one) => one.id !== now.id && one.kind !== "Label").map((one) => toPoints(one, g));
      const step = sized(now.box, now.handle, dx, dy, size, [...others, ...sketches.map((one) => toPoints(one, g))], near, now.square);
      latest.current = new Map([[now.id, toPercent(step.rect, g)]]);
      setGuides(step.guides);
      preview(latest.current);
    } else if (Math.hypot(dx, dy) * scale >= shaky || frame) {
      const inside = { x: Math.max(0, Math.min(size.width, at.x)), y: Math.max(0, Math.min(size.height, at.y)) };
      setFrame(spanned(now.from, inside));
    }
  };
  const release = (event: ReactPointerEvent) => {
    const now = grip.current;
    // A tap beside the fields lets go of them. If it was the start of scrolling, this never comes.
    if (tapped.current === 0) {
      tapped.current = null;
      choose([]);
    }
    if (!now) return;
    const drawn = frame;
    const places = latest.current;
    end();
    if (now.kind === "move" || now.kind === "size") {
      if (places) return place(places);
      if (now.kind === "size") return;
      if (chosen.length > 1) choose([now.click]);
      const again = pressed.current.id === now.click && event.timeStamp - pressed.current.at < 450;
      pressed.current = { id: now.click, at: event.timeStamp };
      if (again || event.pointerType === "touch") open();
    } else if (now.kind === "draw") {
      const isDrawn = drawn && drawn.w * scale > 8 && drawn.h * scale > 8;
      draw(isDrawn ? toPercent(drawn, g) : pointOf(event), now.more);
    } else if (drawn) {
      const hit = here.filter((one) => {
        const box = toPoints(one, g);
        return box.x < drawn.x + drawn.w && box.x + box.w > drawn.x && box.y < drawn.y + drawn.h && box.y + box.h > drawn.y;
      });
      choose([...new Set([...(now.more ? chosen : []), ...hit.map((one) => one.id)])]);
    } else if (!now.more) choose([]);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: every field on the page is a button, and the list beside it does all of this with keys
    <div
      ref={sheet}
      className="sheet"
      data-tool={tool ?? undefined}
      data-testid="sheet"
      style={{ width: size.width * scale, height: size.height * scale, "--pt": `${scale}px` } as React.CSSProperties}
      onPointerDown={pressSheet}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={end}
    >
      <PdfPage doc={base.doc} page={page} width={size.width * scale} />
      <div className="sheet-fields" data-user-content="">
        {captions(controls, base.pages, browserPen.measure)
          .filter((one) => one.page === page)
          .map((one) => (
            // The button of the field says the same to screen readers.
            <span key={`${one.id} ${one.bold}`} className="sheet-caption" aria-hidden="true" style={{ left: `${one.x}%`, top: `${one.y}%`, width: `${one.w}%`, height: `${one.h}%` }}>
              <Face control={one} box={toPoints(one, g)} scale={scale} />
            </span>
          ))}
        {here.map((control) => {
          const isChosen = chosen.includes(control.id);
          const box = toPoints(control, g);
          const isSmall = Math.min(box.w, box.h) * scale < small && box.w * scale < 2 * small;
          const isTight = Math.min(box.w, box.h) * scale < tight;
          const text = textIn(control).replace(/\s+/g, " ").trim().slice(0, 60);
          const answer = control.kind === "Radio" ? control.choices : text;
          const name = control.kind === "Label" ? text : answer ? `${control.name}: ${answer}` : control.name;
          return (
            <div key={control.id} className="field" data-kind={control.kind} data-chosen={isChosen || undefined} data-outline={control.outline || undefined} style={{ left: `${control.x}%`, top: `${control.y}%`, width: `${control.w}%`, height: `${control.h}%` }}>
              <button
                id={controlId(control.id)}
                type="button"
                className="field-body"
                aria-label={t("Edit {name}", { name })}
                aria-pressed={isChosen}
                title={`${t(kindLook[control.kind].title)}: ${name}`}
                onPointerDown={(event) => pressField(event, control)}
                onClick={(event) => {
                  // Keys and fingers choose here, the mouse did it already.
                  const isTap = tapped.current === control.id;
                  tapped.current = null;
                  if (event.detail !== 0 && !isTap) return;
                  if (only?.id === control.id && !event.shiftKey) open();
                  else choose(event.shiftKey ? [...new Set([...chosen, control.id])] : [control.id]);
                }}
              >
                <Face control={control} box={box} scale={scale} />
              </button>
              {control.required ? <span className="field-needed" aria-hidden="true" /> : null}
              {only?.id === control.id && !tool
                ? handles
                    .filter((handle) => (isSmall ? handle === "se" : isTight ? handle === "nw" || handle === "se" : handle.length === 2 || (!isTick(control) && (handle === "e" || handle === "w" ? box.h * scale > small : box.w * scale > 60))))
                    .map((handle) => (
                      <span
                        key={handle}
                        className="field-handle"
                        data-at={handle}
                        data-only={isSmall || undefined}
                        onPointerDown={(event) => {
                          if (event.button !== 0) return;
                          event.stopPropagation();
                          hold(event, { kind: "size", from: pointOf(event), id: control.id, box, handle, square: isTick(control) });
                        }}
                      />
                    ))
                : null}
            </div>
          );
        })}
        {sketches.map((one) => (
          <button
            key={one.key}
            type="button"
            className="sketch"
            data-kind={one.kind}
            aria-label={t("Make a field here: {name}", { name: one.name || t("no name yet") })}
            style={{ left: `${one.x}%`, top: `${one.y}%`, width: `${one.w}%`, height: `${one.h}%` }}
            onPointerDown={(event) => (tool ? undefined : event.stopPropagation())}
            onClick={() => (tool ? undefined : take(one))}
          >
            {(one.w * size.width * scale) / 100 > 70 && (one.h * size.height * scale) / 100 > 13 ? <span>{one.name}</span> : null}
          </button>
        ))}
        {guides.x !== undefined ? <span className="guide guide-x" style={{ left: `${(guides.x * 100) / size.width}%` }} /> : null}
        {guides.y !== undefined ? <span className="guide guide-y" style={{ top: `${(guides.y * 100) / size.height}%` }} /> : null}
        {frame ? <span className="frame" data-drawing={!!tool} style={{ left: `${(frame.x * 100) / size.width}%`, top: `${(frame.y * 100) / size.height}%`, width: `${(frame.w * 100) / size.width}%`, height: `${(frame.h * 100) / size.height}%` }} /> : null}
      </div>
    </div>
  );
}
