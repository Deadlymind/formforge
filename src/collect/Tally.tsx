"use client";
// Counts the way it is done on paper: four strokes, and the fifth across them.
import type { Column } from "@/engine/table";

/** From here on a bar says more than a crowd of strokes. */
const mostStrokes = 60;
/** No two strokes of a pencil are the same, but these stay the same when the page is drawn again. */
const wobble = (seed: number) => ((seed * 7919) % 13) / 13 - 0.5;

function Gate({ strokes, seed }: { strokes: number; seed: number }) {
  return (
    <svg className="gate" viewBox="0 0 34 26" width={34} height={26} aria-hidden="true">
      {Array.from({ length: Math.min(4, strokes) }, (_, at) => {
        const x = 5 + at * 7;
        const lean = wobble(seed + at) * 2.4;
        return <path key={x} d={`M${x + lean} ${3 + wobble(seed + at * 3) * 2}L${x - lean * 0.4} ${23 + wobble(seed + at * 5) * 2}`} />;
      })}
      {strokes === 5 ? <path d={`M${1 + wobble(seed)} ${19 + wobble(seed + 2) * 3}L${32} ${6 + wobble(seed + 4) * 3}`} /> : null}
    </svg>
  );
}

export function Tally({ column, counts }: { column: Column; counts: readonly { text: string; count: number }[] }) {
  const most = Math.max(1, ...counts.map((one) => one.count));
  return (
    <section className="tally">
      <h3>
        <bdi>{column.title}</bdi>
      </h3>
      <dl>
        {counts.map(({ text, count }, row) => (
          <div key={text}>
            <dt>
              <bdi>{text}</bdi>
            </dt>
            <dd>
              <span className="tally-count">{count}</span>
              {most <= mostStrokes ? (
                <span className="tally-gates">
                  {Array.from({ length: Math.ceil(count / 5) }, (_, at) => (
                    <Gate key={`${at + 1}`} strokes={Math.min(5, count - at * 5)} seed={row * 31 + at * 17 + 3} />
                  ))}
                </span>
              ) : (
                <span className="tally-bar" style={{ width: `${(count * 100) / most}%` }} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
