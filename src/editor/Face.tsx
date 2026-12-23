"use client";
// What a field looks like on the page while it is being set up.
import { ChevronDown, PenLine } from "lucide-react";
import { type Control, choicesOf, type Rect } from "@/engine/model";
import { browserPen, stacks } from "@/engine/paint";
import { leading, roomIn, settle, wrap } from "@/engine/text";

/** What stands in a field, or on the page, before anybody has filled anything in. */
export function textIn({ kind, value, choices }: Control): string {
  if (kind === "Dropdown") return choicesOf(choices).includes(value) ? value : "";
  return kind === "Label" || kind === "Text" || kind === "Paragraph" ? value : "";
}

/** `box` is the size in points, `scale` how many pixels a point has. The button around it says to screen readers what is seen here. */
export function Face({ control, box, scale }: { control: Control; box: Rect; scale: number }) {
  const { kind, font, typeface, bold, align } = control;
  if (kind === "Checkbox" || kind === "Radio") return control.value ? <span className={kind === "Radio" ? "face-dot" : "face-cross"} /> : null;
  if (kind === "Label") {
    // The same line breaks as in the PDF.
    const lines = wrap(control.value, box.w + 0.5, (text) => browserPen.measure(text, font, typeface, bold));
    return (
      <span className="face-label" aria-hidden="true" style={{ font: `${bold ? 700 : 400} ${font * scale}px/${leading} ${stacks[typeface]}`, textAlign: align }}>
        {lines.map((line, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines of one text
          <span key={at} dir="auto">
            {line || "\u00a0"}
          </span>
        ))}
      </span>
    );
  }
  const text = textIn(control);
  const cells = control.comb && control.limit && kind === "Text" ? control.limit : 0;
  // As large as in the PDF, where a long text is written smaller.
  const fit = settle(text, font, roomIn(box.w, box.h, control.outline ? 1 : 0, { multiline: kind === "Paragraph", cells: cells || undefined }), (part, points) => browserPen.measure(part, points, typeface));
  const style = { "--edge": control.outline ? 3 : 2, font: `400 ${fit.size * scale}px/${leading} ${stacks[typeface]}`, textAlign: align } as React.CSSProperties;
  const small = Math.max(9, Math.min(13, Math.min(box.h * 0.62, 10.5) * scale));
  return (
    <>
      {cells ? <span className="face-comb" style={{ backgroundSize: `${100 / cells}% 100%` }} /> : null}
      {text ? (
        <span className="face-text" aria-hidden="true" data-kind={kind} style={style}>
          {fit.cells
            ? [...text].map((letter, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: letters in their boxes
                <span key={at} className="face-letter" style={{ width: `${100 / cells}%` }}>
                  {letter}
                </span>
              ))
            : text}
        </span>
      ) : (
        <span className="face-name" aria-hidden="true" data-kind={kind} style={{ fontSize: small }}>
          {kind === "Signature" ? <PenLine size={small + 3} /> : null}
          {/* A name that is printed beside its field is not needed in it as well. */}
          {control.caption ? null : <span>{control.name}</span>}
        </span>
      )}
      {kind === "Dropdown" ? <ChevronDown className="face-arrow" size={Math.min(18, box.h * scale * 0.7)} aria-hidden="true" /> : null}
    </>
  );
}
