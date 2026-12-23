"use client";
// Filling in a real PDF: its own pages, with working inputs where its fields
// are, or all its questions in one list, which is kinder on a phone.
import { ChevronDown, Download, FileText, List, PencilRuler } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { Signature } from "@/engine/fill";
import { PdfInputError } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import { isChoice } from "@/engine/table";
import { locale, plural, t } from "@/i18n";
import { type History, save, SendMenu, toast, useCommands } from "@/kit";
import { marked } from "@/lib/naming";
import { PdfPage } from "@/lib/PdfPage";
import { closePages } from "@/lib/pdfjs";
import { useNear, useWide } from "@/lib/useWide";
import { Undos, ZoomGroup } from "@/ui/BarParts";
import { real, useZoom } from "@/ui/use-zoom";
import { useLocale } from "@/use-locale";
import { type Answering, fitOf, idOf, isAnswered, isCut, isMissing, isOpen, type OpenForm, openForm, type Question } from "./form";
import { FieldInput, type InputProps } from "./Inputs";
import { SignDialog } from "./SignDialog";
import "./fill.css";

type SheetProps = Omit<InputProps, "question" | "place"> & { form: OpenForm; page: number; width: number };
function FillSheet({ form, page, width, ...rest }: SheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const near = useNear(sheet, "900px");
  const size = form.pages[page];
  return (
    <div ref={sheet} className="fill-sheet" data-page={page + 1} style={{ width, aspectRatio: `${size.width} / ${size.height}` }}>
      {near ? <PdfPage doc={form.doc} page={page} width={width} withoutFields /> : null}
      <div className="fill-fields" style={{ "--pt": `calc(100cqw / ${size.width})` } as React.CSSProperties} data-user-content="">
        {form.questions.flatMap((question) =>
          question.places.map((place, at) => {
            if (place.page !== page) return null;
            const { rect, width: across, height: tall, border } = place;
            const fit = fitOf(question, at, rest.answering);
            const comb = fit?.cells ? across / fit.cells : 0;
            return (
              <div
                key={idOf(question, at)}
                className="fill-field"
                data-kind={question.kind}
                data-comb={comb > 0 || undefined}
                data-done={isAnswered(question, rest.answering) || undefined}
                style={
                  {
                    left: `${rect.x}%`,
                    top: `${rect.y}%`,
                    width: `${rect.w}%`,
                    height: `${rect.h}%`,
                    "--letter": fit?.size ?? (question.size || Math.min(12, tall * 0.68)),
                    "--edge": border + 2,
                    "--comb": comb,
                    "--face": question.typeface === "Courier" ? "var(--type)" : question.typeface === "Times" ? '"Times New Roman", serif' : "Arial, sans-serif",
                    textAlign: question.align,
                  } as React.CSSProperties
                }
              >
                <FieldInput question={question} place={at} {...rest} />
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}

function FillList({ form, ...rest }: Omit<SheetProps, "page" | "width">) {
  return (
    <ol className="fill-list" data-user-content="">
      {form.questions.map((question) => (
        <li key={question.key} data-missing={(rest.strict && isMissing(question, rest.answering)) || undefined}>
          {isChoice(question) ? (
            <fieldset disabled={question.readOnly}>
              <legend>{question.required ? `${question.title} *` : question.title}</legend>
              {question.options.map(({ value, label }) => {
                // An answer may stand on several pages, but is asked for once.
                const at = question.places.findIndex((one) => one.state === value);
                return at < 0 ? null : (
                  <label key={value} className="tick">
                    <FieldInput question={question} place={at} {...rest} />
                    <span>{label}</span>
                  </label>
                );
              })}
            </fieldset>
          ) : question.kind === "Checkbox" ? (
            <label className="tick">
              <FieldInput question={question} {...rest} />
              <span>{question.required ? `${question.title} *` : question.title}</span>
            </label>
          ) : (
            <div className="cell">
              <label htmlFor={idOf(question)}>{question.required ? `${question.title} *` : question.title}</label>
              <FieldInput question={question} {...rest} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

const views = [
  { list: false, icon: FileText, title: "As a page" },
  { list: true, icon: List, title: "As a list" },
];
/** A page is not shown wider than this unless someone zooms in, so that most of it can be seen. */
const wideEnough = 794;

type Props = {
  bytes: Uint8Array;
  name: string;
  answers: History<Answering>;
  /** What stands at the start of the bar. */
  lead: ReactNode;
  /** More to do with the form, below the settings. */
  extra?: ReactNode;
  /** The bar has other switches already, so the ones here are small. */
  compact?: boolean;
  /** Hears that the file is open. */
  accept?: () => void;
  /** Takes a file that cannot be opened back. If it does, nothing more has to be said here. */
  refuse?: (reason: string) => boolean;
  /** Opens the PDF where boxes can be put on it. */
  edit?: () => void;
};
/** Fills the frame of a tool: its bar, its download, its desk and its settings. */
export function FillView({ bytes, name, answers, lead, extra, compact = false, accept, refuse, edit }: Props) {
  useLocale();
  const { value: answering, set: change } = answers;
  const [opened, setForm] = useState<OpenForm | null>(null);
  // While another file is being opened, the last one is off the desk.
  const form = opened?.bytes === bytes ? opened : null;
  const [problem, setProblem] = useState("");
  const [asList, setAsList] = useState(false);
  /** In percent of the real size, or nothing as long as the page fits. */
  const [zoom, setZoom] = useState<number | null>(null);
  const [strict, setStrict] = useState(false);
  const [signing, setSigning] = useState<Question | null>(null);
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [desk, setDesk] = useState<HTMLElement | null>(null);
  const wide = useWide(desk);
  const verdict = useRef({ accept, refuse });
  useEffect(() => {
    verdict.current = { accept, refuse };
  });

  useEffect(() => {
    let live = true;
    let mine: OpenForm | undefined;
    setProblem("");
    setStrict(false);
    openForm(bytes).then(
      (result) => {
        mine = result;
        if (!live) return closePages(result.doc);
        setForm(result);
        verdict.current.accept?.();
        // Boxes on a page are too small for thumbs. All questions in one column are not.
        if (matchMedia("(max-width: 640px)").matches) setAsList(result.questions.length > 0);
      },
      (error) => {
        if (!live) return;
        const reason = error instanceof PdfInputError ? t(error.message) : t("Could not open this PDF. Choose an intact, unencrypted document.");
        if (!verdict.current.refuse?.(reason)) setProblem(reason);
      },
    );
    return () => {
      live = false;
      closePages(mine?.doc);
    };
  }, [bytes]);

  const answer = useCallback(
    (field: string, value: string[]) => {
      toast.dismiss("missing");
      change((before) => ({ ...before, answers: { ...before.answers, [field]: value } }), `answer-${field}`);
    },
    [change],
  );
  const signed = (field: string, signature: Signature | undefined) => {
    toast.dismiss("missing");
    change((before) => {
      const { [field]: _old, ...signatures } = before.signatures;
      return { ...before, signatures: signature ? { ...signatures, [field]: signature } : signatures };
    });
  };
  const questions = form?.questions.filter(isOpen) ?? [];
  const needed = questions.filter((one) => one.required);
  const missing = questions.filter((one) => isMissing(one, answering));
  const cut = questions.filter((one) => isCut(one, answering));
  const empty = questions.filter((one) => !isAnswered(one, answering));
  const ready = !!form && !problem && form.questions.length > 0;
  /** Nothing can be filled in here, so there is nothing to zoom, undo or count either. */
  const isBare = !!problem || (!!form && !ready);

  const goTo = (question: Question | undefined) => {
    const target = question ? document.getElementById(idOf(question)) : null;
    target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    target?.focus({ preventScroll: true });
  };
  const next = () => {
    const at = questions.findIndex((one) => one.places.some((_, index) => document.activeElement?.id === idOf(one, index)));
    goTo([...questions.slice(at + 1), ...questions.slice(0, at + 1)].find((one) => !isAnswered(one, answering)));
  };

  const make = async (): Promise<Uint8Array> => {
    const { fillPdf } = await import("@/engine/fill");
    const date = new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date());
    return fillPdf(bytes, { answers: answering.answers, signatures: answering.signatures, signedText: t("Signed on {date}", { date }), flatten, pen: browserPen });
  };
  const outName = marked(name, t("filled"));
  const store = async () => {
    setBusy(true);
    try {
      save(new Blob([(await make()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), outName);
    } catch {
      toast.error(t("The filled form could not be made. Check the answers and try again."));
    } finally {
      setBusy(false);
    }
  };
  /** What is better mended before the form goes out, with the box where that can be done. */
  const doubts = [
    ...(missing.length ? [{ at: missing[0], text: plural(missing.length, "{count} required box is still empty", "{count} required boxes are still empty") }] : []),
    ...(cut.length ? [{ at: cut[0], text: t("The answer to “{name}” is too long for its box. The end of it would be cut off.", { name: cut[0].title }) }] : []),
  ];
  const finish = (from = 0) => {
    const doubt = doubts[from];
    if (!doubt) return void store();
    setStrict(true);
    goTo(doubt.at);
    toast.error(doubt.text, { id: "missing", action: { label: t("Save it anyway"), onClick: () => finish(from + 1) } });
  };
  /** The answers that were about to be sent when these doubts came up. */
  const warned = useRef<Answering | null>(null);
  const send = async () => {
    const [doubt] = doubts;
    if (doubt && warned.current !== answering) {
      warned.current = answering;
      setStrict(true);
      goTo(doubt.at);
      toast.error(doubt.text, { id: "missing", description: t("To send the form as it is, choose the app once more.") });
      // The reason has been given, so nothing more has to be said about it.
      throw new DOMException("The form is not finished.", "AbortError");
    }
    return [new File([(await make()) as Uint8Array<ArrayBuffer>], outName, { type: "application/pdf" })];
  };
  useCommands([
    { id: "save-filled", title: t("Save the filled form"), group: t("Fill in"), keys: "mod+s", run: () => finish(), when: ready && !busy },
    { id: "next-empty", title: t("Go to the next empty box"), group: t("Fill in"), keys: "alt+n", run: next, when: empty.length > 0, whileWriting: true },
    { id: "undo", title: t("Undo"), group: t("Fill in"), keys: "mod+z", run: answers.undo, when: answers.canUndo },
    { id: "redo", title: t("Redo"), group: t("Fill in"), keys: ["mod+shift+z", "mod+y"], run: answers.redo, when: answers.canRedo },
  ]);

  const shared = { answering, answer, sign: setSigning, strict };
  const widest = Math.max(1, ...(form?.pages.map((one) => one.width) ?? []));
  const fit = Math.min(2, wide / widest, Math.max(real, wideEnough / widest));
  const scale = zoom === null ? fit : (zoom / 100) * real;
  useZoom(asList ? null : desk, ".fill-sheet", (scale / real) * 100, setZoom);
  const place = signing?.places[0];
  const signedPage = place && form ? form.pages[place.page] : undefined;
  const done = needed.length ? needed.length - missing.length : questions.length - empty.length;
  const total = needed.length || questions.length;
  const progress = needed.length ? t("{count} of {total} required boxes filled in", { count: done, total }) : t("{count} of {total} boxes filled in", { count: done, total });
  return (
    <>
      <div className="work-bar">
        {lead}
        {isBare ? null : (
          <>
            <fieldset className={compact ? "work-group work-icons" : "work-group work-switch"} aria-label={t("Show the form")}>
              {views.map(({ list, icon: Icon, title }) => (
                <button key={title} type="button" className={compact ? "icon-btn" : undefined} aria-pressed={asList === list} title={compact ? t(title) : undefined} onClick={() => setAsList(list)}>
                  <Icon size={18} aria-hidden="true" />
                  <span className={compact ? "unseen" : undefined}>{title}</span>
                </button>
              ))}
            </fieldset>
            <Undos history={answers} />
            {asList ? null : <ZoomGroup zoom={(scale / real) * 100} fits={zoom === null} set={setZoom} />}
          </>
        )}
      </div>
      <div className="work-main">
        <p className="work-progress">{ready ? progress : null}</p>
        <button type="button" className="btn btn-main" onClick={() => finish()} disabled={!ready || busy}>
          <Download size={18} aria-hidden="true" />
          Save the filled form
        </button>
      </div>

      <div ref={setDesk} className="work-desk">
        {problem ? (
          <p className="work-problem" role="alert" data-user-content="">
            {problem}
          </p>
        ) : !form ? (
          <p className="work-wait" role="status">
            Opening PDF…
          </p>
        ) : !form.questions.length ? (
          <div className="work-problem">
            <p>This PDF has no boxes to fill in. The editor can look for them on the page and turn them into fields.</p>
            {edit ? (
              <button type="button" className="btn btn-main" onClick={edit}>
                <PencilRuler size={18} aria-hidden="true" />
                Open it in the editor
              </button>
            ) : null}
          </div>
        ) : asList ? (
          <FillList form={form} {...shared} />
        ) : wide ? (
          form.pages.map((size, page) => <FillSheet key={`${page + 1}`} form={form} page={page} width={Math.round(size.width * scale)} {...shared} />)
        ) : null}
      </div>

      {isBare ? null : (
        <aside className="work-side" aria-label={t("Before you save")}>
          <div className="fill-progress">
            <p role="status">{progress}</p>
            <progress value={done} max={Math.max(1, total)} aria-label={t("Boxes filled in")} />
          </div>
          <button type="button" className="btn btn-small" onClick={next} disabled={!empty.length}>
            <ChevronDown size={18} aria-hidden="true" />
            Go to the next empty box
          </button>
          {form?.scripted ? <p className="note">This form works some boxes out by itself in other programs. That does not happen here, so fill them in and check the sums.</p> : null}
          <label className="tick">
            <input type="checkbox" checked={flatten} onChange={(event) => setFlatten(event.currentTarget.checked)} />
            <span>Print the answers onto the page</span>
          </label>
          <p className="note">Such a copy has no boxes left to type in. The Collect page cannot read it.</p>
          <SendMenu like={{ name: outName, type: "application/pdf" }} make={send} className="btn btn-small" disabled={!ready || busy} />
          {extra}
        </aside>
      )}

      {signing && place && signedPage ? (
        <SignDialog
          title={signing.title}
          aspect={(place.rect.w * signedPage.width) / Math.max(1, place.rect.h * signedPage.height)}
          value={answering.signatures[signing.key]}
          onSign={(signature) => signed(signing.key, signature)}
          onClose={() => {
            const field = document.getElementById(idOf(signing));
            setSigning(null);
            field?.focus();
          }}
        />
      ) : null}
    </>
  );
}
