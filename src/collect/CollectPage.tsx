"use client";
// The pile of forms that came back: read on this device, shown as one table.
import { Copy, Download, Eraser, FilePlus2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collect, type CsvOptions, isCountable, type Table, tally, toCsv, twins } from "@/engine/table";
import { toXlsx, xlsxType } from "@/engine/xlsx";
import { locale, plural, t } from "@/i18n";
import { copy, save, SendMenu, toast, useCommands, useDraft, useHistory, useIntake } from "@/kit";
import { take } from "@/lib/handoff";
import { readReplies, type Returned, type Trouble } from "@/lib/replies";
import { tableWords } from "@/lib/words";
import { Answer, lengthOf } from "@/ui/Answer";
import { Undos } from "@/ui/BarParts";
import { edges } from "@/ui/edges";
import { FileMenu } from "@/ui/FileMenu";
import { SavedNote } from "@/ui/SavedNote";
import { useReturning } from "@/ui/use-returning";
import { useLocale } from "@/use-locale";
import { Tally } from "./Tally";
import "@/ui/answers.css";
import "@/ui/work.css";
import "./collect.css";

type Pile = { replies: Returned[]; /** Made up, for a first look, in this language. */ example?: string };
const none: Pile = { replies: [] };
type Format = "xlsx" | NonNullable<CsvOptions["separator"]>;
/** So many rows are drawn at once. The table that is saved always has all of them. */
const page = 200;
/** From here on the table scrolls by itself, below a head that stays. */
const long = 14;

/** Copies of a form often differ only at the end of their names: "form (2).pdf". A long name is cut before that. */
function cutAt(name: string): number {
  const at = name.search(/(?:[\s_(-][^\s_(-]{0,8})?\.[a-z0-9]{1,5}$/i);
  return at < 0 ? name.length : at;
}

function Answers({ table, rows, remove }: { table: Table; rows: Table["rows"]; remove: (id: number) => void }) {
  const longest = rows.reduce((most, row) => Math.max(most, row.file.length), 0);
  return (
    <table className="answers" style={{ "--longest": longest } as React.CSSProperties} data-user-content="">
      <thead>
        <tr>
          <th scope="col">
            <span>{t("File")}</span>
          </th>
          {table.columns.map((column) => (
            <th key={column.key} scope="col" data-length={lengthOf(column.title)}>
              <span>
                <bdi>{column.title}</bdi>
              </span>
            </th>
          ))}
          <td />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row" title={row.file} aria-label={row.file} data-cut={row.file.length > 24 || undefined}>
              <span dir="auto">
                <span>{row.file.slice(0, cutAt(row.file))}</span>
                <span>{row.file.slice(cutAt(row.file))}</span>
              </span>
            </th>
            {row.cells.map((cell, at) => (
              <Answer key={table.columns[at].key} cell={cell} />
            ))}
            <td className="answers-tool">
              <button type="button" className="icon-btn" aria-label={t("Remove {name}", { name: row.file })} title={t("Remove {name}", { name: row.file })} onClick={() => remove(row.id)}>
                <X size={17} aria-hidden="true" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CollectPage() {
  const lang = useLocale();
  const pile = useHistory<Pile>(none);
  const { replies, example: spoken } = pile.value;
  const isExample = !!spoken;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [troubles, setTroubles] = useState<Trouble[]>([]);
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [shown, setShown] = useState(page);
  const [format, setFormat] = useState<Format>("xlsx");
  const [mark, setMark] = useState<string | null>(null);
  /** Whether anything was found to start with. */
  const [looked, setLooked] = useState(false);
  const { set, reset } = pile;
  const work = useMemo(() => (isExample || !replies.length ? null : { replies }), [isExample, replies]);
  const draft = useDraft<{ replies: Returned[] }>("collect", work, reset);
  const { ready: isRestored, savedAt, forget } = draft;
  // A table that was emptied is still empty on the next visit.
  useEffect(() => {
    if (isRestored && !work && savedAt !== null) void forget();
  }, [isRestored, work, savedAt, forget]);
  useReturning("collect", looked, !!work);
  const present = useRef(pile.value);
  useEffect(() => {
    present.current = pile.value;
  });

  /** The files that are being read. What is dropped in the meantime joins them. */
  const stack = useRef<File[]>([]);
  const add = useCallback(
    async (files: File[]) => {
      const isReading = stack.current.length > 0;
      const all = stack.current;
      for (const file of files) all.push(file);
      if (isReading || !all.length) return;
      const own = () => (present.current.example ? [] : present.current.replies);
      const step = (done: number) => setProgress({ done, total: all.length });
      // From here on, to undo is something else than what this message offers.
      toast.dismiss("cleared");
      setTroubles([]);
      step(0);
      try {
        const { replies: more, troubles: left } = await readReplies(all, own(), step);
        setTroubles(left);
        if (!more.length) return;
        // Rows may have gone or come back in the meantime, so the numbers are given out only now.
        const before = own();
        const last = before.reduce((most, one) => Math.max(most, one.id), 0);
        present.current = { replies: [...before, ...more.map((one) => ({ ...one, id: last + one.id }))] };
        set(present.current);
        toast.success(plural(more.length, "{count} form added to the table", "{count} forms added to the table"));
      } catch {
        toast.error(t("The forms could not be read. Reload the page and try again."));
      } finally {
        stack.current = [];
        setProgress(null);
        setLooked(true);
      }
    },
    [set],
  );
  const example = useCallback(async () => {
    const now = locale();
    try {
      const { exampleReplies } = await import("@/lib/examples");
      const result = await readReplies(await exampleReplies(), [], () => undefined);
      if (!present.current.replies.length || present.current.example) reset({ replies: result.replies, example: now });
    } catch {
      toast.error(t("The example could not be made. Add your own forms instead."));
    } finally {
      setLooked(true);
    }
  }, [reset]);

  // A pile from another page comes first, then the one that was left here, then an example.
  const started = useRef(false);
  useEffect(() => {
    if (!isRestored || started.current) return;
    started.current = true;
    void take("collect").then((handed) => {
      if (handed) void add(handed.files);
      else if (!present.current.replies.length) void example();
      else setLooked(true);
    });
  }, [isRestored, add, example]);
  useEffect(() => {
    if (spoken && spoken !== lang) void example();
  }, [lang, spoken, example]);

  const clear = () => {
    set(none);
    setTroubles([]);
    toast(t("The table is empty again."), { id: "cleared", action: { label: t("Undo"), onClick: pile.undo } });
  };
  const remove = (id: number) => set((now) => ({ ...now, replies: now.replies.filter((one) => one.id !== id) }));

  // biome-ignore lint/correctness/useExhaustiveDependencies: yes and no are written in the language of the page
  const table = useMemo(() => collect(replies, tableWords()), [replies, lang]);
  const missing = table.rows.reduce((sum, row) => sum + row.missing, 0);
  const gaps = table.rows.filter((row) => row.missing > 0);
  /** What is on the screen. What is saved, copied or sent always has every form. */
  const rows = onlyGaps ? gaps : table.rows;
  const counted = table.columns.flatMap((column, at) => (isCountable(column) ? [{ column, counts: tally(table, at) }] : []));
  const twice = useMemo(() => twins(replies), [replies]);

  const gap = mark ?? t("missing");
  const csv = (separator: NonNullable<CsvOptions["separator"]>) => toCsv(table, { separator, file: t("File"), missing: gap });
  const download = () =>
    format === "xlsx"
      ? save(new Blob([toXlsx(table, { file: t("File"), missing: gap, sheet: t("Answers") })], { type: xlsxType }), `${t("answers")}.xlsx`)
      : save(new Blob([csv(format)], { type: format === "\t" ? "text/tab-separated-values" : "text/csv" }), `${t("answers")}.${format === "\t" ? "tsv" : "csv"}`);
  // Spreadsheets take pasted cells apart at tabs, and need no mark at the start.
  const copyAll = () => void copy(csv("\t").slice(1), t("Copied the table. Paste it into a spreadsheet."));

  const intake = useIntake({ accept: ".pdf", multiple: true, dropText: t("Drop the forms to read their answers"), onFiles: (files) => void add(files) });
  const ready = replies.length > 0 && !progress;
  useCommands([
    { id: "add-forms", title: t("Add forms"), group: t("Collect"), keys: "mod+o", run: intake.pick },
    { id: "save-table", title: t("Download the table"), group: t("Collect"), keys: "mod+s", run: download, when: ready },
    { id: "copy-table", title: t("Copy the table"), group: t("Collect"), keys: "mod+shift+c", run: copyAll, when: ready },
    { id: "undo", title: t("Undo"), group: t("Collect"), keys: "mod+z", run: pile.undo, when: pile.canUndo },
    { id: "redo", title: t("Redo"), group: t("Collect"), keys: ["mod+shift+z", "mod+y"], run: pile.redo, when: pile.canRedo },
    { id: "clear-table", title: t("Clear the table"), group: t("Collect"), run: clear, when: replies.length > 0 && !isExample },
  ]);

  const count = plural(replies.length, "{count} form", "{count} forms");
  const isWaiting = !looked && !progress;
  return (
    <section className="work" aria-label={t("Collect forms that came back")}>
      {intake.field}
      {isExample || !replies.length ? (
        <div className="work-strip">
          <h1>Collect the forms that came back</h1>
          <p>{isWaiting || (isExample && replies.length) ? t("Below is an example: six people entered the vegetable show. Drop your own filled PDFs anywhere on this page to begin.") : t("Drop the filled PDFs anywhere on this page. Every form becomes a row, and every question a column.")}</p>
          <button type="button" className="btn btn-small btn-main" onClick={intake.pick}>
            <FilePlus2 size={18} aria-hidden="true" />
            Add your forms
          </button>
        </div>
      ) : (
        <h1 className="unseen">Collect the forms that came back</h1>
      )}
      <div className="work-bar">
        <FileMenu
          name={count}
          title={t("What to do with these forms")}
          actions={[
            { icon: FilePlus2, title: t("Add forms"), run: intake.pick },
            { icon: Eraser, title: t("Clear the table"), run: clear, disabled: !replies.length || isExample },
          ]}
        />
        <Undos history={pile} />
        <label className="work-group collect-filter tick">
          <input type="checkbox" checked={onlyGaps} disabled={!gaps.length && !onlyGaps} onChange={(event) => setOnlyGaps(event.currentTarget.checked)} />
          <span>Only forms with gaps</span>
        </label>
      </div>
      <div className="work-main">
        <button type="button" className="btn btn-main" onClick={download} disabled={!ready}>
          <Download size={18} aria-hidden="true" />
          Download the table
        </button>
      </div>

      <div className="work-desk collect-desk" data-waiting={isWaiting || undefined}>
        {progress ? (
          <div className="work-wait" role="status">
            <p>{t("Reading form {number} of {total}", { number: Math.min(progress.done + 1, progress.total), total: progress.total })}</p>
            <progress value={progress.done} max={progress.total} aria-label={t("Forms read")} />
          </div>
        ) : null}
        {troubles.length ? (
          <section className="collect-troubles" role="alert">
            <h2>{plural(troubles.length, "{count} file was left out", "{count} files were left out")}</h2>
            <button type="button" className="icon-btn" aria-label={t("Close")} onClick={() => setTroubles([])}>
              <X size={18} aria-hidden="true" />
            </button>
            <ul data-user-content="">
              {troubles.slice(0, 20).map((one, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two files may share a name
                <li key={at}>
                  <strong>{one.file}</strong>
                  <span>{one.text}</span>
                </li>
              ))}
            </ul>
            {troubles.length > 20 ? <p>{plural(troubles.length - 20, "and {count} more", "and {count} more")}</p> : null}
          </section>
        ) : null}
        {!progress && rows.length ? (
          <>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a table that scrolls sideways has to take the keyboard */}
            <section ref={edges} className="sheet-scroll" data-long={rows.length > long || undefined} tabIndex={0} aria-label={t("Answers")}>
              <Answers table={table} rows={rows.slice(0, shown)} remove={remove} />
            </section>
            {rows.length > shown ? (
              <button type="button" className="btn btn-small collect-more" onClick={() => setShown(rows.length)}>
                {t("Show all {count} rows", { count: rows.length })}
              </button>
            ) : null}
            {counted.length && !onlyGaps ? (
              <div className="tallies" data-user-content="">
                {counted.map(({ column, counts }) => (
                  <Tally key={column.key} column={column} counts={counts} />
                ))}
              </div>
            ) : null}
          </>
        ) : null}
        {!progress && !rows.length ? <p className="work-wait">{replies.length ? t("None of the forms has a gap.") : looked ? t("No forms yet. Drop them here, or press Add your forms.") : t("Reading the example…")}</p> : null}
      </div>

      <aside className="work-side" aria-label={t("Before you save")}>
        <dl className="collect-sum">
          <div>
            <dt>Forms</dt>
            <dd>{replies.length}</dd>
          </div>
          <div>
            <dt>Questions</dt>
            <dd>{table.columns.length}</dd>
          </div>
          <div data-bad={missing > 0}>
            <dt>Answers missing</dt>
            <dd>{missing}</dd>
          </div>
        </dl>
        {twice.length ? (
          <div className="note" role="status" data-user-content="">
            {twice.slice(0, 3).map(({ file, same }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two files may share a name
              <p key={at}>{t("{name} says the same as {other}. Both are in the table.", { name: file, other: same })}</p>
            ))}
            {twice.length > 3 ? <p>{plural(twice.length - 3, "and {count} more", "and {count} more")}</p> : null}
          </div>
        ) : null}
        {table.columns.some((one) => one.kind === "Signature") ? <p className="note">{t("“Signed” only means that there is a signature. Nobody has checked whose it is.")}</p> : null}
        <label className="cell">
          <span>A missing answer says</span>
          <input value={gap} maxLength={40} onChange={(event) => setMark(event.currentTarget.value)} data-user-content="" />
        </label>
        <label className="cell">
          <span>Download the table as</span>
          <select value={format} onChange={(event) => setFormat(event.currentTarget.value as Format)}>
            <option value="xlsx">a spreadsheet (XLSX)</option>
            <option value=",">text with commas (CSV)</option>
            <option value=";">text with semicolons (CSV)</option>
            <option value={"\t"}>text with tabs (TSV)</option>
          </select>
        </label>
        <p className="note">A spreadsheet keeps every answer as it was written. From a text file, some programs turn 01067 into 1067 and 1/2 into a date.</p>
        <button type="button" className="btn btn-small" onClick={copyAll} disabled={!ready}>
          <Copy size={17} aria-hidden="true" />
          Copy the table
        </button>
        <SendMenu like={{ name: "answers.csv", type: "text/csv" }} make={() => [new File([csv(",")], `${t("answers")}.csv`, { type: "text/csv" })]} className="btn btn-small" disabled={!ready} />
        <SavedNote draft={draft} />
      </aside>
    </section>
  );
}
