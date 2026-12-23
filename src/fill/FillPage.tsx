"use client";
// For people who were sent a form: open it, fill it in, sign it, save a copy.
import { FileUp, History, PencilRuler, RotateCcw } from "lucide-react";
import { t } from "@/i18n";
import { toast, useCommands, useIntake } from "@/kit";
import { hand } from "@/lib/handoff";
import { FileMenu } from "@/ui/FileMenu";
import { SavedNote } from "@/ui/SavedNote";
import { useReturning } from "@/ui/use-returning";
import { useLocale } from "@/use-locale";
import { FillView } from "./FillView";
import { usePaper } from "./use-paper";
import "@/ui/work.css";

export function FillPage() {
  const lang = useLocale();
  const { paper, failed, answers, isBlank, goBack, open, accept, refuse, clear, draft } = usePaper(lang);
  useReturning("fill", !!paper || failed, !!paper && !paper.example);
  const intake = useIntake({ accept: ".pdf", dropText: t("Drop the form to fill it in"), onFiles: ([file]) => void open(file) });
  const edit = () => {
    if (!paper) return;
    const file = new File([paper.bytes as Uint8Array<ArrayBuffer>], paper.name, { type: "application/pdf" });
    void hand("editor", { file }).catch(() => toast.error(t("This browser refuses to store anything. Open the editor and choose the file there.")));
  };
  useCommands([
    { id: "open", title: t("Open a form"), group: t("Fill in"), keys: "mod+o", run: intake.pick },
    { id: "clear-answers", title: t("Clear all answers"), group: t("Fill in"), run: clear, when: !isBlank },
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
          answers={answers}
          accept={accept}
          refuse={refuse}
          edit={edit}
          extra={<SavedNote draft={draft} />}
          lead={
            <FileMenu
              name={paper.name}
              title={t("What to do with this file")}
              actions={[
                { icon: FileUp, title: t("Open another form"), run: intake.pick },
                ...(goBack ? [{ icon: History, title: t("Go back to {name}", { name: goBack.name }), run: goBack.run }] : []),
                { icon: RotateCcw, title: t("Clear all answers"), run: clear, disabled: isBlank },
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
