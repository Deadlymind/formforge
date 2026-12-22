"use client";
// The form that is being filled in: where it comes from, the answers so far, and
// how both are kept on this device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { maxBytes } from "@/engine/model";
import { locale, t } from "@/i18n";
import { toast, useDraft, useHistory } from "@/kit";
import { take } from "@/lib/handoff";
import { newId } from "@/lib/id";
import { useSettled } from "@/lib/settled";
import { type Answering, nothing } from "./form";

export type Paper = { id: string; name: string; bytes: Uint8Array; /** Made up, for a first look, in this language. */ example?: string };
type Left = Answering & { id: string };

const isBlank = ({ answers, signatures }: Answering) => !Object.values(answers).some((one) => one.length) && !Object.keys(signatures).length;

export function usePaper(lang: string) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const [failed, setFailed] = useState(false);
  const answers = useSettled(useHistory<Answering>(nothing), "cleared");
  const { value, set, reset, undo } = answers;
  const isTouched = answers.canUndo || answers.canRedo || !isBlank(value);
  const present = useRef({ paper, value });
  useEffect(() => {
    present.current = { paper, value };
  });

  // The file is large and stays the same, so it is stored apart from the answers.
  const worth = !!paper && (!paper.example || isTouched);
  const work = useMemo<Left | null>(() => (paper && worth ? { id: paper.id, ...value } : null), [paper, worth, value]);
  const left = useRef<{ file?: Paper; work?: Left }>({});
  const fileDraft = useDraft<Paper>("fill-file", worth ? paper : null, (stored) => {
    left.current.file = stored;
  });
  const workDraft = useDraft<Left>("fill", work, (stored) => {
    left.current.work = stored;
  });

  /** What was here before the last file, in case that turns out not to be a form. */
  const last = useRef<{ paper: Paper; value: Answering } | null>(null);
  const put = useCallback(
    (next: { paper: Paper; value: Answering }) => {
      setPaper(next.paper);
      reset(next.value);
    },
    [reset],
  );
  const open = useCallback(
    async (file: File) => {
      if (file.size > maxBytes) {
        toast.error(t("Choose a PDF under 40 MB."), { id: "opened" });
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { paper: old, value: said } = present.current;
      last.current = old && { paper: old, value: said };
      put({ paper: { id: newId(), name: file.name, bytes }, value: nothing });
      if (old && !old.example && !isBlank(said)) toast(t("Opened {name}", { name: file.name }), { id: "opened", action: { label: t("Go back to {name}", { name: old.name }), onClick: () => put({ paper: old, value: said }) } });
      else toast.dismiss("opened");
    },
    [put],
  );
  /** Takes a file back that cannot be filled in. Says whether there was something to return to. */
  const refuse = useCallback(
    (reason: string) => {
      const before = last.current;
      last.current = null;
      if (!before) return false;
      put(before);
      toast.error(reason, { id: "opened" });
      return true;
    },
    [put],
  );
  const example = useCallback(async () => {
    setFailed(false);
    const spoken = locale();
    try {
      const { exampleForm } = await import("@/lib/examples");
      const { name, bytes } = await exampleForm();
      if (!present.current.paper || present.current.paper.example) put({ paper: { id: newId(), name, bytes, example: spoken }, value: nothing });
    } catch {
      setFailed(true);
    }
  }, [put]);

  // A form from another page comes first, then one that was left here, then an example.
  const ready = fileDraft.ready && workDraft.ready;
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void take("fill").then(async (handed) => {
      const { file, work: before } = left.current;
      const stored = file && { paper: file, value: before?.id === file.id ? { answers: before.answers, signatures: before.signatures } : nothing };
      // Another app may have sent a file already.
      const isBusy = !!present.current.paper;
      if (handed && !isBusy) await open(handed.file);
      if (handed || isBusy) {
        if (stored && !isBlank(stored.value)) toast(t("Your earlier form is still here."), { id: "opened", action: { label: t("Go back to {name}", { name: stored.paper.name }), onClick: () => put(stored) } });
      } else if (stored) put(stored);
      else void example();
    });
  }, [ready, open, example, put]);
  // The example is written again when the language changes, unless someone has started on it.
  useEffect(() => {
    if (paper?.example && paper.example !== lang && !isTouched) void example();
  }, [lang, paper, isTouched, example]);

  const clear = () => {
    set(nothing);
    toast(t("All answers are cleared."), { id: "cleared", action: { label: t("Undo"), onClick: undo } });
  };
  return { paper, failed, answers, isBlank: isBlank(value), open, refuse, clear };
}
