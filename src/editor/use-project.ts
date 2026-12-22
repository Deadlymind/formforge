"use client";
// Opens things in the editor, remembers them on this device and brings them
// back: what another page sent, what was left here, or an example.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fieldsFrom } from "@/engine/find/take";
import { PdfInputError } from "@/engine/model";
import { locale, t } from "@/i18n";
import { toast, useDraft, useHistory } from "@/kit";
import { fileOf, type Stored, useFile } from "@/lib/files";
import { take } from "@/lib/handoff";
import { newId } from "@/lib/id";
import { closePages } from "@/lib/pdfjs";
import { useSettled } from "@/lib/settled";
import { kindNames } from "@/lib/words";
import type { Safe } from "@/ui/SavedNote";
import { type Base, baseOf, type Form, lift, openFile, pdfName, type Project } from "./project";

export type Opened = {
  project: Project;
  form: Form;
  /** Look for places to fill in at once. */
  look?: boolean;
  /** Which field to begin with. */
  choose?: number;
  /** Someone has worked on it already, so it is no mere example any more. */
  worked?: boolean;
};
/** `looking` says whether the places that the finder saw are on the page. */
type Work = { file: Stored; form: Form; looking: boolean };
/** What is written at every pause. The PDF itself is kept beside it. */
type Left = Form & { id: string; name: string; looking: boolean };
const empty: Form = { controls: [], lifted: false };
/** So many fields of the example are made. The rest waits in pencil. */
const begun = 5;

async function example(): Promise<Opened> {
  const spoken = locale();
  const [{ exampleClaim }, { findFields }] = await Promise.all([import("@/lib/examples"), import("@/lib/finder")]);
  const { name, bytes } = await exampleClaim();
  const { base } = await baseOf(bytes);
  const { found } = await findFields(base.doc, 0, []);
  const controls = fieldsFrom(found, 0, base.pages[0], [], [], kindNames()).slice(0, begun);
  return { project: { id: newId(), name, base, example: spoken }, form: { controls, lifted: false }, look: true, choose: controls.at(-2)?.id };
}
async function bring({ file, form, looking }: Work): Promise<Opened> {
  const { base } = await baseOf(file.bytes);
  const lifted = form.lifted ? (await lift(file.bytes)).base : undefined;
  return { project: { id: file.id, name: file.name, example: file.example, base, lifted }, form, look: looking, worked: true };
}
async function recall({ id, controls, lifted, looking }: Left): Promise<Work | undefined> {
  const file = await fileOf("editor", id);
  return file && { file, form: { controls, lifted }, looking };
}
const storedFrom = ({ id, name, base, example: spoken }: Project): Stored => ({ id, name, bytes: base.bytes, example: spoken });

export function useProject(lang: string, looking: boolean, onOpen: (opened: Opened) => void) {
  const [project, setProject] = useState<Project | null>(null);
  const form = useSettled(useHistory<Form>(empty), "taken");
  /** The name of what is being opened. */
  const [opening, setOpening] = useState<string | null>("");
  const [failed, setFailed] = useState(false);
  /** False while the example is as it was. */
  const [changed, setChanged] = useState(false);
  /** What was on the desk before, if there was some work in it. */
  const [earlier, setEarlier] = useState<Work | null>(null);
  const run = useRef(0);
  const { reset, set } = form;
  const present = useRef({ project, form: form.value, changed, looking, onOpen });
  useEffect(() => {
    present.current = { project, form: form.value, changed, looking, onOpen };
  });

  /** Runs one opening at a time. The last one wins, however long the others take. */
  const start = useCallback(
    async (name: string, work: () => Promise<Opened>, { quiet = false }: { quiet?: boolean } = {}): Promise<boolean> => {
      run.current += 1;
      const mine = run.current;
      setOpening(name);
      setFailed(false);
      for (const old of ["opened", "problem", "full"]) toast.dismiss(old);
      try {
        const opened = await work();
        if (mine !== run.current) {
          closePages(opened.project.base.doc);
          closePages(opened.project.lifted?.doc);
          return false;
        }
        const { project: old, form: oldForm, changed: wasChanged, looking: wasLooking } = present.current;
        // The page that is on show lets go of the old PDF first.
        setTimeout(() => {
          closePages(old?.base.doc);
          closePages(old?.lifted?.doc);
        }, 400);
        setProject(opened.project);
        setChanged(!!opened.worked);
        reset(opened.form);
        present.current.onOpen(opened);
        // Nothing gets lost by opening something else.
        if (old && !quiet && (wasChanged || !old.example) && oldForm.controls.length) {
          const before = { file: storedFrom(old), form: oldForm, looking: wasLooking };
          setEarlier(before);
          toast(t("Opened {name}", { name: opened.project.name }), { id: "opened", action: { label: t("Go back to {name}", { name: old.name }), onClick: () => void start(old.name, () => bring(before)) } });
        } else setEarlier((one) => (one?.file.id === opened.project.id ? null : one));
        return true;
      } catch (error) {
        if (mine !== run.current) return false;
        toast.error(error instanceof PdfInputError ? t(error.message) : t("Unable to open this file."), { id: "opened" });
        setFailed(!present.current.project);
        return false;
      } finally {
        if (mine === run.current) setOpening(null);
      }
    },
    [reset],
  );

  const open = useCallback(
    (picked: File) =>
      start(picked.name, async () => {
        const { project: opened, form: own, bare } = await openFile(picked);
        return { project: opened, form: own, look: bare };
      }),
    [start],
  );
  const openBlank = useCallback(
    () =>
      start(t("Untitled form"), async () => {
        const { blankPdf } = await import("@/engine/issue");
        return { project: { id: newId(), name: pdfName(t("Untitled form")), base: (await baseOf(await blankPdf())).base }, form: empty };
      }),
    [start],
  );
  const openExample = useCallback(() => start("", example), [start]);
  /** Goes on with work that was kept here. */
  const resume = useCallback(
    (left: Left) =>
      start(
        left.name,
        async () => {
          const work = await recall(left);
          if (!work) throw new Error("The PDF of this work is gone.");
          return bring(work);
        },
        { quiet: true },
      ),
    [start],
  );

  const worth = !!project && (changed || !project.example);
  const work = useMemo<Left | null>(() => (project && worth ? { id: project.id, name: project.name, looking, ...form.value } : null), [project, worth, looking, form.value]);
  const file = useMemo(() => (project && worth ? storedFrom(project) : null), [project, worth]);
  const isFileRefused = useFile("editor", file);
  const left = useRef<Left | null>(null);
  const started = useRef(false);
  const { ready, savedAt, pending, refused } = useDraft<Left>("editor", work, (stored) => {
    // On opening it waits for its turn. Later it is the version of another tab, and someone has asked for it.
    if (started.current) void resume(stored);
    else left.current = stored;
  });

  // The first thing to see: what was sent here, then what was left here, then the example.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const before = left.current;
    const offer = async () => {
      const own = before?.controls.length ? await recall(before) : undefined;
      if (!own) return;
      setEarlier(own);
      toast(t("Your earlier form is still here."), { id: "opened", action: { label: t("Go back to {name}", { name: own.file.name }), onClick: () => void start(own.file.name, () => bring(own)) } });
    };
    void take("editor").then(async (handed) => {
      // Another app may have sent a file already.
      if (run.current) return offer();
      if (handed) {
        const done = "file" in handed ? await open(handed.file) : await start(handed.name, async () => ({ project: { id: newId(), name: pdfName(handed.name), base: (await baseOf(handed.bytes)).base }, form: { controls: handed.controls, lifted: false } }));
        if (done) return offer();
      }
      if (before && (await resume(before))) return;
      if (!present.current.project) await openExample();
    });
  }, [ready, open, openExample, resume, start]);

  // The example speaks the language of the page until someone begins to work on it.
  useEffect(() => {
    if (project?.example && project.example !== lang && !changed) void openExample();
  }, [lang, project, changed, openExample]);
  useEffect(
    () => () => {
      closePages(present.current.project?.base.doc);
      closePages(present.current.project?.lifted?.doc);
    },
    [],
  );

  const change = useCallback(
    (next: (form: Form) => Form, label?: string) => {
      // Whatever was wrong may be put right by this.
      toast.dismiss("problem");
      setChanged(true);
      set(next, label);
    },
    [set],
  );
  /** Takes the fields of the PDF over, so that they can be edited like new ones. */
  const adopt = async () => {
    if (!project) return;
    const { base, controls } = await lift(project.base.bytes);
    setProject((now) => (now?.id === project.id ? { ...now, lifted: base } : now));
    change((now) => ({ lifted: true, controls: [...controls, ...now.controls.map((one, at) => ({ ...one, id: controls.length + at + 1 }))] }));
  };
  const base: Base | null = project ? (form.value.lifted && project.lifted ? project.lifted : project.base) : null;
  const goBack = earlier && { name: earlier.file.name, run: () => void start(earlier.file.name, () => bring(earlier)) };
  const draft: Safe = { savedAt, pending, refused: refused || isFileRefused };
  return { project, base, form, change, goBack, open, openBlank, openExample, adopt, opening, failed, draft };
}
