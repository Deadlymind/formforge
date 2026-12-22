"use client";
// For people who were sent a form: open it, fill it in, sign it, save a copy.
import { FileUp, PencilRuler, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { maxBytes } from "@/engine/model";
import { t } from "@/i18n";
import { toast, useCommands, useDraft, useIntake } from "@/kit";
import { hand, take } from "@/lib/handoff";
import { FileMenu } from "@/ui/FileMenu";
import { useLocale } from "@/use-locale";
import { type Answering, nothing } from "./form";
import { FillView } from "./FillView";
import "@/ui/work.css";

type Paper = { name: string; bytes: Uint8Array; answering: Answering; /** Made up, for a first look. */ example?: boolean };

const untouched = ({ answering }: Paper) => !Object.keys(answering.answers).length && !Object.keys(answering.signatures).length;
const filed = ({ name, bytes }: Paper) => new File([bytes as Uint8Array<ArrayBuffer>], name, { type: "application/pdf" });

export function FillPage() {
  const lang = useLocale();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [failed, setFailed] = useState(false);
  const draft = useDraft<Paper>("fill", paper && !(paper.example && untouched(paper)) ? paper : null, setPaper);
  const started = useRef(false);

  const open = useCallback(async (file: File) => {
    if (file.size > maxBytes) {
      toast.error(t("Choose a PDF under 40 MB."));
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    setPaper((before) => {
      if (before && !before.example && !untouched(before)) toast(t("Opened {name}", { name: file.name }), { action: { label: t("Go back to {name}", { name: before.name }), onClick: () => setPaper(before) } });
      return { name: file.name, bytes, answering: nothing };
    });
  }, []);
  const example = useCallback(async () => {
    setFailed(false);
    try {
      const { exampleForm } = await import("@/lib/examples");
      const { name, bytes } = await exampleForm();
      setPaper((before) => (before && !before.example ? before : { name, bytes, answering: nothing, example: true }));
    } catch {
      setFailed(true);
    }
  }, []);

  // A form from another page comes first, then one that was left here, then an example.
  const isEmpty = !paper;
  useEffect(() => {
    if (!draft.ready || started.current) return;
    started.current = true;
    void take("fill").then((work) => {
      if (work) void open(work.file);
      else if (isEmpty) void example();
    });
  }, [draft.ready, isEmpty, open, example]);
  // The example is written again when the language changes, unless someone has started on it.
  const spoken = useRef(lang);
  useEffect(() => {
    if (spoken.current === lang) return;
    spoken.current = lang;
    if (paper?.example && untouched(paper)) void example();
  }, [lang, paper, example]);

  const intake = useIntake({ accept: ".pdf", dropText: t("Drop the form to fill it in"), onFiles: ([file]) => void open(file) });
  const change = useCallback((next: (before: Answering) => Answering) => setPaper((before) => (before ? { ...before, answering: next(before.answering) } : before)), []);
  const clear = () => {
    if (!paper) return;
    const before = paper;
    setPaper({ ...before, answering: nothing });
    toast(t("All answers are cleared."), { action: { label: t("Undo"), onClick: () => setPaper(before) } });
  };
  const edit = () => {
    if (paper) void hand("editor", { file: filed(paper) }).catch(() => toast.error(t("This browser refuses to store anything. Open the editor and choose the file there.")));
  };
  useCommands([
    { id: "open", title: t("Open a form"), group: t("Fill in"), keys: "mod+o", run: intake.pick },
    { id: "clear-answers", title: t("Clear all answers"), group: t("Fill in"), run: clear, when: !!paper && !untouched(paper) },
  ]);

  return (
    <section className="work" aria-label={t("Fill in a form")}>
      {intake.field}
      {!paper || paper.example ? (
        <div className="work-strip">
          <h1>Fill in the form you were sent</h1>
          <p>Below is an example to try out. Open your own PDF, type into its boxes, sign it and save a copy to send back.</p>
          <button type="button" className="btn btn-small btn-main" onClick={intake.pick}>
            <FileUp size={18} aria-hidden="true" />
            Open your form
          </button>
        </div>
      ) : (
        <h1 className="unseen">Fill in the form you were sent</h1>
      )}
      {paper ? (
        <FillView
          bytes={paper.bytes}
          name={paper.name}
          answering={paper.answering}
          change={change}
          lead={
            <FileMenu
              name={paper.name}
              title={t("What to do with this file")}
              actions={[
                { icon: FileUp, title: t("Open another form"), run: intake.pick },
                { icon: RotateCcw, title: t("Clear all answers"), run: clear, disabled: untouched(paper) },
                { icon: PencilRuler, title: t("Change the form in the editor"), run: edit },
              ]}
            />
          }
        />
      ) : (
        <div className="work-desk">
          {failed ? (
            <p className="work-problem" role="alert">
              The example could not be made. Open your own form instead.
            </p>
          ) : (
            <p className="work-wait" role="status">
              Opening PDF…
            </p>
          )}
        </div>
      )}
    </section>
  );
}
