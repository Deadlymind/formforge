"use client";
// The form that is being filled in: where it comes from, the answers so far, and
// how both are kept on this device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { maxBytes } from "@/engine/model";
import { locale, t } from "@/i18n";
import { toast, useDraft, useHistory } from "@/kit";
import { fileOf, type Stored, useFile } from "@/lib/files";
import { take } from "@/lib/handoff";
import { newId } from "@/lib/id";
import type { Safe } from "@/ui/SavedNote";
import { type Answering, nothing } from "./form";

/** A form with what was written into it. */
type Filled = { paper: Stored; value: Answering };
/** What is written at every pause. The form itself is kept beside it. */
type Left = Answering & { id: string };

const isBlank = ({ answers, signatures }: Answering) => !Object.values(answers).some((one) => one.length) && !Object.keys(signatures).length;
async function recall({ id, answers, signatures }: Left): Promise<Filled | undefined> {
  const paper = await fileOf("fill", id);
  return paper && { paper, value: { answers, signatures } };
}

export function usePaper(lang: string) {
  const [paper, setPaper] = useState<Stored | null>(null);
  /** Which form was opened last. A file that is none never gets that far, and is not kept. */
  const [opened, setOpened] = useState("");
  const [earlier, setEarlier] = useState<Filled | null>(null);
  const [failed, setFailed] = useState(false);
  const answers = useHistory<Answering>(nothing);
  const { value, set, reset, undo } = answers;
  const isTouched = answers.canUndo || answers.canRedo || !isBlank(value);
  const present = useRef({ paper, value, opened });
  useEffect(() => {
    present.current = { paper, value, opened };
  });

  const put = useCallback(
    (next: Filled) => {
      setPaper(next.paper);
      reset(next.value);
    },
    [reset],
  );
  /** What was here before the last file, in case that turns out not to be a form. */
  const last = useRef<Filled | null>(null);
  const show = useCallback(
    (next: Filled) => {
      const { paper: old, value: said, opened: isOpen } = present.current;
      if (old && old.id === isOpen) last.current = { paper: old, value: said };
      // What these messages offer belongs to the form that goes now.
      for (const old of ["opened", "cleared", "missing", "limit"]) toast.dismiss(old);
      put(next);
    },
    [put],
  );
  const run = useRef(0);
  const open = useCallback(
    async (file: File) => {
      if (file.size > maxBytes) {
        toast.error(t("Choose a PDF under 40 MB."), { id: "opened" });
        return;
      }
      run.current += 1;
      const mine = run.current;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // Of two files that were chosen quickly the last one counts, however long the other takes.
        if (mine === run.current) show({ paper: { id: newId(), name: file.name, bytes }, value: nothing });
      } catch {
        toast.error(t("Unable to open this file."), { id: "opened" });
      }
    },
    [show],
  );
  /** The file is a form and lies on the desk. What was filled in before it stays within reach. */
  const accept = useCallback(() => {
    const { paper: now } = present.current;
    const before = last.current;
    last.current = null;
    if (!now) return;
    setOpened(now.id);
    if (before && !before.paper.example && !isBlank(before.value)) {
      setEarlier(before);
      toast(t("Opened {name}", { name: now.name }), { id: "opened", action: { label: t("Go back to {name}", { name: before.paper.name }), onClick: () => show(before) } });
    } else setEarlier((one) => (one?.paper.id === now.id ? null : one));
  }, [show]);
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

  const worth = !!paper && paper.id === opened && (!paper.example || isTouched);
  const work = useMemo<Left | null>(() => (paper && worth ? { id: paper.id, ...value } : null), [paper, worth, value]);
  const isFileRefused = useFile("fill", worth ? paper : null);
  const left = useRef<Left | null>(null);
  const started = useRef(false);
  const { ready, savedAt, pending, refused } = useDraft<Left>("fill", work, (stored) => {
    // On opening it waits for its turn. Later it is the version of another tab, and someone has asked for it.
    if (!started.current) left.current = stored;
    else void recall(stored).then((other) => (other ? put(other) : toast.error(t("Unable to open this file."), { id: "opened" })));
  });

  // A form from another page comes first, then one that was left here, then an example.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void take("fill").then(async (handed) => {
      const before = left.current && (await recall(left.current));
      // Another app may have sent a file already.
      const isBusy = !!present.current.paper;
      if (!handed && !isBusy) {
        if (before) put(before);
        else await example();
        return;
      }
      if (handed && !isBusy) await open(handed.file);
      if (!before || isBlank(before.value)) return;
      setEarlier(before);
      toast(t("Your earlier form is still here."), { id: "opened", action: { label: t("Go back to {name}", { name: before.paper.name }), onClick: () => show(before) } });
    });
  }, [ready, open, show, example, put]);
  // The example is written again when the language changes, unless someone has started on it.
  useEffect(() => {
    if (paper?.example && paper.example !== lang && !isTouched) void example();
  }, [lang, paper, isTouched, example]);

  const clear = () => {
    set(nothing);
    toast(t("All answers are cleared."), { id: "cleared", action: { label: t("Undo"), onClick: undo } });
  };
  const goBack = earlier && { name: earlier.paper.name, run: () => show(earlier) };
  const draft: Safe = { savedAt, pending, refused: refused || isFileRefused };
  return { paper, failed, answers, isBlank: isBlank(value), goBack, open, accept, refuse, clear, draft };
}
