"use client";
// The form that was just made comes back six times. The answers are written into
// real copies of the PDF and read out of them again, as on the Collect page.
import { Download, Files, Table2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { browserPen } from "@/engine/paint";
import type { Table } from "@/engine/table";
import { plural, t } from "@/i18n";
import { save, toast } from "@/kit";
import { hand } from "@/lib/handoff";
import { tableWords } from "@/lib/words";
import { Paper, type PaperAnswers } from "@/ui/Paper";
import { useLocale } from "@/use-locale";
import { type Answered, answers } from "./people";
import type { Made } from "./use-issued";

type Back = { of: Made; table: Table; files: File[] };

/** What the paper shows, by the name of its fields. */
function written({ composed }: Made, person: Answered): PaperAnswers {
  const shown: Record<string, string> = {};
  for (const [ask, name] of Object.entries(composed.asked)) {
    const said = person.says[ask as keyof Answered["says"]];
    if (!said || ask === "signature") continue;
    const options = composed.controls.filter((one) => one.kind === "Radio" && one.name === name).map((one) => one.choices);
    shown[name] = ask === "choice" ? (options[person.choice % Math.max(1, options.length)] ?? "") : said;
  }
  return shown;
}

/** Fills in the PDF for every person and reads the copies back. */
async function sendBack(made: Made, crowd: readonly Answered[]): Promise<Back> {
  const [{ fillCopies }, { readReplies }, { collect }] = await Promise.all([import("@/lib/copies"), import("@/lib/replies"), import("@/engine/table")]);
  const files = await fillCopies(made, crowd);
  const { replies } = await readReplies(files, [], () => undefined);
  return { of: made, table: collect(replies, tableWords()), files };
}

export function Returns({ made }: { made: Made | null }) {
  const lang = useLocale();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the answers are written again in another language
  const crowd = useMemo(answers, [lang]);
  const [back, setBack] = useState<Back | null>(null);
  const [busy, setBusy] = useState(false);
  /** How many copies have been read into the table so far. */
  const [read, setRead] = useState(0);
  const steps = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Another form means another pile.
  const current = back && back.of === made ? back : null;
  const done = current ? Math.min(read, crowd.length) : 0;

  useEffect(() => () => steps.current.forEach(clearTimeout), []);

  const gather = async () => {
    if (!made) return;
    setBusy(true);
    try {
      const result = await sendBack(made, crowd);
      setBack(result);
      const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
      steps.current.forEach(clearTimeout);
      setRead(quiet ? crowd.length : 1);
      if (!quiet) steps.current = crowd.slice(1).map((_, at) => setTimeout(() => setRead(at + 2), 170 * (at + 1)));
    } catch {
      toast.error(t("The copies could not be read. Change something about the form and try again."));
    } finally {
      setBusy(false);
    }
  };
  const missing = current?.table.rows.reduce((sum, row) => sum + row.missing, 0) ?? 0;
  const columns = current?.table.columns ?? [];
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
          {made
            ? crowd.map((person, at) => (
                <div key={person.name} className="pile-sheet" data-read={at < done} style={{ "--at": at } as React.CSSProperties}>
                  <Paper composed={made.composed} measure={browserPen.measure} answers={written(made, person)} signature={person.says.signature ? { typed: person.name } : undefined} label="" />
                </div>
              ))
            : null}
        </div>
        <div className="returns-table">
          {current ? (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a table that scrolls sideways has to take the keyboard
            <div className="sheet-scroll" tabIndex={0} role="region" aria-label={t("Answers")}>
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
                  {current.table.rows.map((row, at) => (
                    <tr key={row.id} data-in={at < done}>
                      {row.cells.map((cell, index) => (
                        <td key={columns[index].key} data-state={cell.state}>
                          {at < done ? (cell.state === "missing" ? t("missing") : cell.text) : ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <table className="answers answers-empty" aria-hidden="true">
              <tbody>
                {crowd.map((person) => (
                  <tr key={person.name}>
                    <td />
                    <td />
                    <td />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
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
              <>
                <button type="button" className="btn btn-main" onClick={() => void gather()} disabled={!made?.fields || busy}>
                  <Table2 size={18} aria-hidden="true" />
                  Collect the answers
                </button>
                {made && !made.fields ? <p>The form asks for nothing yet. Tick something in its second part.</p> : null}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
