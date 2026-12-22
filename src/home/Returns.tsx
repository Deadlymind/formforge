"use client";
// The form that was just made comes back six times. Two copies have been read
// already. The rest is written into real copies of the PDF and read out of them
// again, as on the Collect page.
import { Download, Files, Table2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Composed } from "@/engine/compose";
import { browserPen } from "@/engine/paint";
import { collect, type Table } from "@/engine/table";
import { plural, t } from "@/i18n";
import { save, toast } from "@/kit";
import { hand } from "@/lib/handoff";
import { tableWords } from "@/lib/words";
import { Paper, type PaperAnswers } from "@/ui/Paper";
import { useLocale } from "@/use-locale";
import { type Answered, answers, saidBy } from "./people";
import type { Made } from "./use-issued";
import "@/ui/answers.css";

type Back = { of: Composed; table: Table; files: File[] };
/** So many copies lie in the table from the start, so that it explains itself. */
const early = 2;
/** The page is written once, on some day. The visitor's own day comes in a moment later. */
const someDay = Date.UTC(2026, 5, 12);

/** What the paper shows, by the name of its fields. */
function written({ controls, asked }: Composed, person: Answered): PaperAnswers {
  const shown: Record<string, string> = {};
  for (const [ask, name] of Object.entries(asked)) {
    const said = person.says[ask as keyof Answered["says"]];
    if (!said || ask === "signature") continue;
    const options = controls.filter((one) => one.kind === "Radio" && one.name === name).map((one) => one.choices);
    shown[name] = ask === "choice" ? (options[person.choice % Math.max(1, options.length)] ?? "") : said;
  }
  return shown;
}

/** Fills in the PDF for every person and reads the copies back. */
async function sendBack(made: Made, crowd: readonly Answered[]): Promise<Back> {
  const [{ fillCopies }, { readReplies }] = await Promise.all([import("@/lib/copies"), import("@/lib/replies")]);
  const files = await fillCopies(made, crowd);
  const { replies } = await readReplies(files, [], () => undefined);
  return { of: made.composed, table: collect(replies, tableWords()), files };
}

/** `made` is the finished PDF of this page, once there is one. */
export function Returns({ composed, made }: { composed: Composed; made: Made | null }) {
  const lang = useLocale();
  const [today, setToday] = useState(someDay);
  useEffect(() => setToday(Date.now()), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the answers are written again in another language
  const crowd = useMemo(() => answers(today), [lang, today]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: so is the table
  const preview = useMemo(() => collect(crowd.map((person, id) => ({ id, file: person.file, fields: saidBy(composed, person) })), tableWords()), [composed, crowd, lang]);
  const [back, setBack] = useState<Back | null>(null);
  const [busy, setBusy] = useState(false);
  /** How many copies have been read into the table so far. */
  const [read, setRead] = useState(early);
  const steps = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Another form means another pile.
  const current = back && back.of === composed ? back : null;
  const { columns, rows } = current?.table ?? preview;
  const done = current ? Math.min(read, crowd.length) : early;

  useEffect(() => () => steps.current.forEach(clearTimeout), []);

  const gather = async () => {
    if (!made) return;
    setBusy(true);
    try {
      setBack(await sendBack(made, crowd));
      const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
      steps.current.forEach(clearTimeout);
      setRead(quiet ? crowd.length : early + 1);
      if (!quiet) steps.current = crowd.slice(early + 1).map((_, at) => setTimeout(() => setRead(early + at + 2), 170 * (at + 1)));
    } catch {
      toast.error(t("The copies could not be read. Change something about the form and try again."));
    } finally {
      setBusy(false);
    }
  };
  const missing = rows.slice(0, done).reduce((sum, row) => sum + row.missing, 0);
  const download = async () => {
    if (!current) return;
    const { toCsv } = await import("@/engine/table");
    save(new Blob([toCsv(current.table, { file: t("File"), missing: t("missing") })], { type: "text/csv" }), `${t("answers")}.csv`);
  };

  return (
    <section className="returns">
      <div className="returns-text">
        <h2>Six people send it back.</h2>
        <p>These are copies of the form at the top of this page, filled in and signed. Drop such a pile on the Collect page and every answer lands in one table. What someone forgot is marked.</p>
      </div>
      <div className="returns-desk">
        <div className="pile" role="img" aria-label={plural(crowd.length - done, "{count} form is still on the pile", "{count} forms are still on the pile")} data-user-content="">
          {crowd.map((person, at) =>
            at < early ? null : (
              <div key={person.name} className="pile-sheet" data-read={at < done} style={{ "--at": at - early } as React.CSSProperties}>
                <Paper composed={composed} measure={browserPen.measure} answers={written(composed, person)} signature={person.says.signature ? { typed: person.name } : undefined} label="" />
              </div>
            ),
          )}
        </div>
        <div className="returns-table">
          {columns.length ? (
            <section
              className="sheet-scroll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a table that scrolls sideways has to take the keyboard
              tabIndex={0}
              aria-label={t("Answers")}
            >
              <table className="answers" data-user-content="">
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column.key} scope="col">
                        {column.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, at) => (
                    <tr key={row.id} data-in={at < done}>
                      {row.cells.map((cell, index) => (
                        <td key={columns[index].key} data-state={at < done ? cell.state : undefined}>
                          {at < done ? <span dir={cell.state === "given" ? "auto" : undefined}>{cell.state === "missing" ? t("missing") : cell.text}</span> : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : (
            <p className="returns-none">The form asks for nothing yet. Tick something in its second part.</p>
          )}
          <div className="returns-actions">
            {current ? (
              <>
                <button type="button" className="btn btn-main" onClick={() => void download()}>
                  <Download size={18} aria-hidden="true" />
                  Download the table
                </button>
                <button type="button" className="btn" onClick={() => void hand("collect", { files: current.files }).catch(() => toast.error(t("This browser refuses to store anything. Save the files and open them there.")))}>
                  <Files size={18} aria-hidden="true" />
                  Open the pile in Collect
                </button>
                <p role="status">{plural(missing, "{count} answer is missing", "{count} answers are missing")}</p>
              </>
            ) : (
              <button type="button" className="btn btn-main" onClick={() => void gather()} disabled={!made?.fields || busy || !columns.length}>
                <Table2 size={18} aria-hidden="true" />
                Collect the other four
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
