"use client";
// Filling in a real PDF: its own pages, with working inputs where its fields
// are, or all its questions in one list, which is kinder on a phone.
import { ChevronDown, Download, FileText, List, Minus, Plus } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { PdfInputError } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import { locale, plural, t } from "@/i18n";
import { fileName, save, SendMenu, toast, useCommands } from "@/kit";
import { PdfPage } from "@/lib/PdfPage";
import { closePages } from "@/lib/pdfjs";
import { useNear, useWide } from "@/lib/useWide";
import { useLocale } from "@/use-locale";
import { type Answering, idOf, isAnswered, isMissing, isOpen, type OpenForm, openForm, type Question } from "./form";
import { FieldInput, type InputProps } from "./Inputs";
import { SignDialog } from "./SignDialog";
import "./fill.css";

export const stemOf = (name: string) => name.replace(/\.pdf$/i, "").replace(/-(?:fillable|filled)$/i, "") || "form";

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
            const { rect } = place;
            const tall = (rect.h * size.height) / 100;
            const wide = (rect.w * size.width) / 100;
            const letter = question.size || Math.min(12, tall * 0.68);
            const comb = question.comb && question.limit ? wide / question.limit : 0;
            return (
              <div
                key={idOf(question, at)}
                className="fill-field"
                data-kind={question.kind}
                data-done={isAnswered(question, rest.answering) || undefined}
                style={
                  {
                    left: `${rect.x}%`,
                    top: `${rect.y}%`,
                    width: `${rect.w}%`,
                    height: `${rect.h}%`,
                    "--letter": letter,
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
        <li key={question.name} data-missing={(rest.strict && isMissing(question, rest.answering)) || undefined}>
          {question.kind === "Radio" ? (
            <fieldset disabled={question.readOnly}>
              <legend>{question.required ? `${question.title} *` : question.title}</legend>
              {question.places.map((place, at) => (
                <label key={idOf(question, at)} className="tick">
                  <FieldInput question={question} place={at} {...rest} />
                  <span>{question.options.find((one) => one.value === place.state)?.label ?? place.state}</span>
                </label>
              ))}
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

type Props = {
  bytes: Uint8Array;
  name: string;
  answering: Answering;
  change: (next: (before: Answering) => Answering) => void;
  /** What stands at the start of the bar. */
  lead: ReactNode;
  /** More to do with the form, below the settings. */
  extra?: ReactNode;
};
/** Fills the frame of a tool: its bar, its download, its desk and its settings. */
export function FillView({ bytes, name, answering, change, lead, extra }: Props) {
  useLocale();
  const [form, setForm] = useState<OpenForm | null>(null);
  const [problem, setProblem] = useState("");
  const [asList, setAsList] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [strict, setStrict] = useState(false);
  const [signing, setSigning] = useState<Question | null>(null);
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [desk, setDesk] = useState<HTMLElement | null>(null);
  const wide = useWide(desk);

  useEffect(() => {
    let live = true;
    let opened: OpenForm | undefined;
    setProblem("");
    setStrict(false);
    openForm(bytes).then(
      (result) => {
        opened = result;
        if (!live) return closePages(result.doc);
        setForm(result);
        // Boxes on a page are too small for thumbs. All questions in one column are not.
        if (matchMedia("(max-width: 640px)").matches) setAsList(result.questions.length > 0);
      },
      (error) => {
        if (!live) return;
        setForm(null);
        setProblem(error instanceof PdfInputError ? t(error.message) : t("Could not open this PDF. Choose an intact, unencrypted document."));
      },
    );
    return () => {
      live = false;
      closePages(opened?.doc);
    };
  }, [bytes]);

  const answer = useCallback((field: string, value: string[]) => change((before) => ({ ...before, answers: { ...before.answers, [field]: value } })), [change]);
  const questions = form?.questions.filter(isOpen) ?? [];
  const needed = questions.filter((one) => one.required);
  const missing = questions.filter((one) => isMissing(one, answering));
  const empty = questions.filter((one) => !isAnswered(one, answering));
  const ready = !!form && !problem && form.questions.length > 0;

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
  const outName = fileName(`${stemOf(name)}-filled`, "pdf", "form");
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
  const finish = () => {
    if (!missing.length) return void store();
    setStrict(true);
    goTo(missing[0]);
    toast.error(plural(missing.length, "{count} required box is still empty", "{count} required boxes are still empty"), { id: "missing", action: { label: t("Save it anyway"), onClick: () => void store() } });
  };
  useCommands([
    { id: "save-filled", title: t("Save the filled form"), group: t("Fill in"), keys: "mod+s", run: finish, when: ready && !busy },
    { id: "next-empty", title: t("Go to the next empty box"), group: t("Fill in"), keys: "alt+n", run: next, when: empty.length > 0, whileWriting: true },
  ]);

  const shared = { answering, answer, sign: setSigning, strict };
  const width = Math.max(240, Math.round((Math.min(wide, 960) * zoom) / 100));
  const place = signing?.places[0];
  const signedPage = place && form ? form.pages[place.page] : undefined;
  const done = needed.length ? needed.length - missing.length : questions.length - empty.length;
  const total = needed.length || questions.length;
  const progress = needed.length ? t("{count} of {total} required boxes filled in", { count: done, total }) : t("{count} of {total} boxes filled in", { count: done, total });
  return (
    <>
      <div className="work-bar">
        {lead}
        <fieldset className="work-group work-switch" aria-label={t("Show the form")}>
          <button type="button" aria-pressed={!asList} onClick={() => setAsList(false)}>
            <FileText size={18} aria-hidden="true" />
            As a page
          </button>
          <button type="button" aria-pressed={asList} onClick={() => setAsList(true)}>
            <List size={18} aria-hidden="true" />
            As a list
          </button>
        </fieldset>
        {asList ? null : (
          <div className="work-group">
            <button type="button" className="icon-btn" aria-label="Zoom out" title={t("Zoom out")} disabled={zoom <= 100} onClick={() => setZoom((now) => Math.max(100, now - 25))}>
              <Minus size={18} aria-hidden="true" />
            </button>
            <output data-value="">{zoom}%</output>
            <button type="button" className="icon-btn" aria-label="Zoom in" title={t("Zoom in")} disabled={zoom >= 250} onClick={() => setZoom((now) => Math.min(250, now + 25))}>
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div className="work-main">
        <p className="work-progress">{ready ? progress : null}</p>
        <button type="button" className="btn btn-main" onClick={finish} disabled={!ready || busy}>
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
          <p className="work-problem">This PDF has no boxes to fill in. The editor can look for them on the page and turn them into fields.</p>
        ) : asList ? (
          <FillList form={form} {...shared} />
        ) : wide ? (
          form.pages.map((_, page) => <FillSheet key={`${page + 1}`} form={form} page={page} width={width} {...shared} />)
        ) : null}
      </div>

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
          <span>Print the answers onto the page, so that nobody can change them</span>
        </label>
        <SendMenu like={{ name: outName, type: "application/pdf" }} make={async () => [new File([(await make()) as Uint8Array<ArrayBuffer>], outName, { type: "application/pdf" })]} className="btn btn-small" disabled={!ready || busy} />
        {extra}
      </aside>

      {signing && place && signedPage ? (
        <SignDialog
          title={signing.title}
          aspect={(place.rect.w * signedPage.width) / Math.max(1, place.rect.h * signedPage.height)}
          value={answering.signatures[signing.name]}
          onSign={(signature) =>
            change((before) => {
              const signatures = { ...before.signatures };
              if (signature) signatures[signing.name] = signature;
              else delete signatures[signing.name];
              return { ...before, signatures };
            })
          }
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
