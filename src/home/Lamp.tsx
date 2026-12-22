"use client";
// A paper form under the lamp of a scanner. Wherever the lamp has been, the
// lines and boxes it found are fields. The picture is made up; the finding is not.
import { PencilRuler } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { claim } from "@/engine/claim";
import type { Word } from "@/engine/find/marks";
import type { Found } from "@/engine/find/suggest";
import { fieldsFrom } from "@/engine/find/take";
import { shapeOf } from "@/engine/drawing";
import { browserPen } from "@/engine/paint";
import { rtl, t } from "@/i18n";
import { toast } from "@/kit";
import { hand } from "@/lib/handoff";
import { useNear } from "@/lib/useWide";
import { kindLook } from "@/editor/kinds";
import { claimWords, kindNames } from "@/lib/words";
import { useLocale } from "@/use-locale";

type Seen = { canvas: HTMLCanvasElement; words: Word[]; angle: number; found: Found[] };
const paper = { width: 595, height: 420 };

async function look(): Promise<Seen> {
  const [{ drawScan }, { readScan }, { suggest }] = await Promise.all([import("@/lib/scan"), import("@/lib/finder"), import("@/engine/find/suggest")]);
  await document.fonts.ready;
  const { canvas, words } = drawScan(claim(claimWords(), browserPen.measure, rtl()), browserPen.measure);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No canvas");
  // From here on it is a picture, and the finder knows nothing else about it.
  const scan = await readScan(context.getImageData(0, 0, canvas.width, canvas.height), paper.width);
  return { canvas, words, angle: scan.angle, found: suggest({ marks: scan.marks, words }) };
}

export function Lamp() {
  const lang = useLocale();
  const section = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const near = useNear(section);
  const [seen, setSeen] = useState<Seen | null>(null);
  const [failed, setFailed] = useState(false);
  const [lamp, setLamp] = useState(62);
  const [busy, setBusy] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the page is printed again in another language
  useEffect(() => {
    if (!near) return;
    let live = true;
    look().then(
      (result) => {
        if (!live) return;
        const target = sheet.current;
        if (target) {
          target.width = result.canvas.width;
          target.height = result.canvas.height;
          target.getContext("2d")?.drawImage(result.canvas, 0, 0);
        }
        setSeen(result);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [near, lang]);

  // The lamp passes in reading direction, and a field appears once it is lit as a whole.
  const right = rtl();
  const passed = (one: Found) => (right ? paper.width - one.x : one.x + one.w) <= (paper.width * lamp) / 100 + 1;
  const found = useMemo(() => seen?.found ?? [], [seen]);
  const lit = found.filter(passed);
  // Buttons of one question are one field.
  const fields = (list: readonly Found[]) => list.filter((one, at) => one.group === undefined || list.findIndex((other) => other.group === one.group) === at);

  const open = async () => {
    if (!seen) return;
    setBusy(true);
    try {
      const { canvasPdf } = await import("@/lib/picture");
      const { canvas, angle, words } = seen;
      const bytes = await canvasPdf(canvas, { angle, words, width: paper.width });
      const g = shapeOf(paper);
      const share = seen.found.map((one) => ({ ...one, x: (one.x * 100) / g.width, y: (one.y * 100) / g.height, w: (one.w * 100) / g.width, h: (one.h * 100) / g.height }));
      const controls = fieldsFrom(share, 0, g, [], [], kindNames()).map((one) => ({ ...one, typeface: "Courier" as const }));
      await hand("editor", { name: `${t("Claim for a lost umbrella")}.pdf`, bytes, controls });
    } catch {
      toast.error(t("Could not open this page in the editor. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = ((event.clientX - box.left) * 100) / box.width;
    setLamp(Math.max(0, Math.min(100, right ? 100 - share : share)));
  };
  const at = right ? 100 - lamp : lamp;

  return (
    <section ref={section} className="lamp">
      <div className="lamp-text">
        <h2>It finds the boxes, so you don’t have to draw them.</h2>
        <p>Open a PDF, or a photo of a form on paper. Lines, boxes and circles are measured, and every place to write in turns into a field. If the page has text that can be read, as most PDFs do, the words beside a field become its name.</p>
        <p className="lamp-count" role="status">
          {seen ? t("{count} of {total} fields found", { count: fields(lit).length, total: fields(found).length }) : failed ? t("The sample page could not be read. Reload the page to try again.") : t("Reading the sample page…")}
        </p>
        <ol className="lamp-names typed" data-user-content="" style={{ "--rows": fields(found).length || 12 } as React.CSSProperties}>
          {fields(lit).map((one) => {
            const { icon: Icon } = kindLook[one.kind];
            return (
              <li key={`${one.x} ${one.y}`}>
                <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                <span>{one.name}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="lamp-bed">
        <div className="lamp-window">
          <div
            className="lamp-sheet"
            style={{ "--at": `${at}%` } as React.CSSProperties}
            onPointerDown={(event) => {
              // A finger scrolls the page and uses the slider below.
              if (event.pointerType !== "mouse" || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              move(event);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
            }}
          >
            <canvas ref={sheet} width={1400} height={988} role="img" aria-label={t("A scanned claim for a lost umbrella")} data-ready={!!seen} />
            <div className="lamp-lit">
              <svg className="lamp-found" viewBox={`0 0 ${paper.width} ${paper.height}`} aria-hidden="true" style={{ rotate: `${seen?.angle ?? 0}rad` }}>
                {found.map((one) => (
                  <g key={`${one.x} ${one.y}`}>
                    {one.kind === "Radio" ? <circle cx={one.x + one.w / 2} cy={one.y + one.h / 2} r={one.w / 2 + 1.5} /> : <rect x={one.x + 1} y={one.y + 1} width={one.w - 2} height={one.h - 2} />}
                    {one.w > 60 ? (
                      <text x={right ? one.x + one.w - 6 : one.x + 6} y={one.y + Math.min(one.h, 24) / 2 + 4.2} textAnchor={right ? "end" : "start"}>
                        {one.name}
                      </text>
                    ) : null}
                  </g>
                ))}
              </svg>
            </div>
            <span className="lamp-light" aria-hidden="true" />
          </div>
        </div>
        <label className="lamp-slider">
          <span>Move the lamp across the page</span>
          <input type="range" min={0} max={100} value={Math.round(lamp)} onChange={(event) => setLamp(event.currentTarget.valueAsNumber)} />
        </label>
        <button type="button" className="btn btn-main" onClick={() => void open()} disabled={!seen || busy}>
          <PencilRuler size={18} aria-hidden="true" />
          Open this page in the editor
        </button>
      </div>
    </section>
  );
}
