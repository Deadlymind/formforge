"use client";
// The editor: a PDF on the desk with its fields on it, beside it all fields in
// the order of the Tab key, and a slip with everything about the chosen one.
import { Download, FilePlus2, FileUp, History, ListOrdered, PencilRuler, SlidersHorizontal, SquarePlus, Umbrella } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Alignment, arrange, byPage, type Control, constrain, countFields, display, type Geometry, insert, isField, isTick, type Kind, maxFields, PdfInputError, type Problem, type Rect, readingOrder, toPercent, toPoints, transfer, validate } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import { readsFromRight } from "@/engine/text";
import { type Answering, nothing } from "@/fill/form";
import { FillView } from "@/fill/FillView";
import { locale, plural, rtl, t } from "@/i18n";
import { save, SendMenu, toast, useCommands, useHistory, useIntake } from "@/kit";
import { marked, stemOf } from "@/lib/naming";
import { pictureTypes } from "@/lib/picture";
import { useWide } from "@/lib/useWide";
import { Undos, ZoomGroup } from "@/ui/BarParts";
import { FileMenu } from "@/ui/FileMenu";
import { SavedNote } from "@/ui/SavedNote";
import { useReturning } from "@/ui/use-returning";
import { real, useZoom } from "@/ui/use-zoom";
import { useLocale } from "@/use-locale";
import { PageGroup, ViewSwitch } from "./Bar";
import { FieldList } from "./FieldList";
import { kindLook } from "./kinds";
import { type Around, anotherButton, asKind, copied, makeField, placeAt, takeSketches } from "./make";
import { Note } from "./Note";
import { controlId, Sheet } from "./Sheet";
import { Slip } from "./Slip";
import { around, moved } from "./snap";
import { KindTools } from "./Tools";
import { type Sketch, useFinder } from "./use-finder";
import { useNudge, useWayBack } from "./use-nudge";
import { type Opened, useProject } from "./use-project";
import "@/ui/work.css";
import "./editor.css";

/** On a phone one of these stands below the page. */
type Panel = "add" | "fields" | "edit";

/** Small pages are not blown up beyond this. */
const widest = 2;
const isPhone = () => matchMedia("(max-width: 699px)").matches;
const hasMouse = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

export function Editor() {
  const lang = useLocale();
  const [page, setPage] = useState(0);
  const [chosen, setChosen] = useState<number[]>([]);
  const [tool, setTool] = useState<Kind | null>(null);
  const [drag, setDrag] = useState<ReadonlyMap<number, Rect> | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  /** The finished PDF, while someone tries it out. */
  const [trial, setTrial] = useState<Uint8Array | null>(null);
  const answers = useHistory<Answering>(nothing);
  const { reset: resetAnswers } = answers;
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Whether the form has been refused once. From then on it says what is wrong. */
  const [strict, setStrict] = useState(false);
  /** What was copied, with the pages it was on. It outlives them, so that it can be pasted into another PDF. */
  const [clip, setClip] = useState<{ controls: Control[]; pages: Geometry[] }>({ controls: [], pages: [] });
  const [desk, setDesk] = useState<HTMLElement | null>(null);
  const wide = useWide(desk);

  const onOpen = useCallback(({ look, choose: first }: Opened) => {
    setPage(0);
    setChosen(first === undefined ? [] : [first]);
    setTool(null);
    setDrag(null);
    setZoom(null);
    setTrial(null);
    resetAnswers(nothing);
    setStrict(false);
    setLooking(!!look);
  }, [resetAnswers]);
  const { project, base, form, change, goBack, open, openBlank, openExample, adopt, opening, failed, draft } = useProject(lang, looking, onOpen);
  const { controls } = form.value;
  const find = useFinder(base, controls, () => {
    setLooking(false);
    toast.error(t("The page could not be searched. Draw the fields yourself."));
  });
  const { look, busy: searching, looked } = find;
  const isExample = !project || !!project.example;
  useReturning("editor", !!project || failed, !isExample);
  useEffect(() => {
    if (looking && base && !searching && !looked) look();
  }, [looking, base, searching, looked, look]);

  const pages = base?.pages ?? [];
  const at = Math.min(page, Math.max(0, pages.length - 1));
  const g = pages[at];
  const reserved = base?.reserved ?? [];
  const all: Around = { controls, reserved, pages, wordless: base?.wordless ?? [] };
  /** Whether the page is read from the right. The names of its fields tell, whatever language the visitor speaks. */
  const fromRight = (list: readonly Control[]) => readsFromRight(list.map((one) => one.name || one.value), rtl());
  const shown = drag ? controls.map((one) => ({ ...one, ...drag.get(one.id) })) : controls;
  const picked = shown.filter((one) => chosen.includes(one.id));
  const problem = strict ? validate(controls, reserved) : null;
  const room = maxFields - controls.filter(isField).length;
  const building = !!base && !trial;

  const fit = g && wide ? Math.min(widest, wide / display(g).width) : real;
  const scale = zoom === null ? fit : (zoom / 100) * real;
  useZoom(desk, ".sheet", (scale / real) * 100, setZoom);

  /** Brings a field into view once its page is there. */
  const wanted = useRef<number | null>(null);
  useEffect(() => {
    const element = wanted.current === null ? null : document.getElementById(controlId(wanted.current));
    if (!element) return;
    wanted.current = null;
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  const choose = (ids: number[]) => {
    setChosen(ids);
    const first = controls.find((one) => one.id === ids[0]);
    if (ids.length !== 1 || !first) return;
    [wanted.current] = ids;
    if (first.page !== at) setPage(first.page);
  };
  /** Puts the cursor into the name of the chosen field. */
  const nameIt = () => {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(".slip-name :is(input, textarea)");
    field?.focus({ preventScroll: true });
    field?.select();
  };
  // A new field is named at once. Its slip is there before the next key is pressed, so no letter gets lost.
  const unnamed = useRef(false);
  useLayoutEffect(() => {
    if (unnamed.current) nameIt();
    unnamed.current = false;
  });
  const openSlip = () => {
    if (isPhone()) setPanel("edit");
    // On a phone the keyboard would cover what has just been opened.
    if (!isPhone() || hasMouse()) requestAnimationFrame(nameIt);
  };
  const goTo = (next: number) => {
    setPage(Math.max(0, Math.min(pages.length - 1, next)));
    setChosen([]);
    desk?.scrollTo(0, 0);
  };

  const put = (next: (controls: Control[]) => readonly Control[], label?: string) => change((now) => ({ ...now, controls: byPage(next(now.controls)) }), label);
  const edit = (ids: readonly number[], next: (control: Control) => Control, label?: string) => put((now) => now.map((one) => (ids.includes(one.id) ? next(one) : one)), label);
  const place = (places: ReadonlyMap<number, Rect>, label?: string) => edit([...places.keys()], (one) => ({ ...one, ...places.get(one.id) }), label);
  const isFull = (more = 1) => {
    if (room >= more) return false;
    toast.error(t("Up to 250 new fields per document."), { id: "full" });
    return true;
  };
  /** Adds fields, chooses them and says where they are. */
  const add = (made: readonly Control[], { name = false } = {}) => {
    if (!made.length) return;
    put((now) => insert(now, made, fromRight([...now, ...made])));
    setChosen(made.map((one) => one.id));
    if (made.length === 1) wanted.current = made[0].id;
    if (made[0].page !== at) setPage(made[0].page);
    unnamed.current = name && hasMouse();
  };
  const addByKey = (kind: Kind) => {
    if (g && !isFull()) add([makeField(kind, at, all, undefined, picked[0])], { name: true });
  };
  const draw = (where: Rect | { x: number; y: number }, more: boolean) => {
    if (!tool || !g || isFull()) return;
    if ("w" in where) {
      const box = toPoints(where, g);
      const side = Math.min(box.w, box.h);
      add([makeField(tool, at, all, constrain(tool === "Checkbox" || tool === "Radio" ? toPercent({ ...box, w: side, h: side }, g) : where, g), picked[0])], { name: !more });
    } else {
      const spot = toPercent({ ...where, w: 0, h: 0 }, g);
      const seen = find.open.find((one) => one.page === at && spot.x >= one.x && spot.x <= one.x + one.w && spot.y >= one.y && spot.y <= one.y + one.h);
      // A place that the finder saw is filled exactly, and lends its name.
      const small = tool === "Checkbox" || tool === "Radio";
      if (seen && tool !== "Label" && small === (seen.kind === "Checkbox" || seen.kind === "Radio")) {
        const [made] = takeSketches([seen], all);
        const { x, y, w, h } = made;
        add([{ ...asKind(made, tool, all), x, y, w, h }]);
      } else add([makeField(tool, at, all, placeAt(tool, where, g), picked[0])], { name: !more });
    }
    if (!more) setTool(null);
  };
  const takePlaces = (sketches: readonly Sketch[]) => {
    if (isFull()) return;
    const made = takeSketches(sketches.slice(0, room), all);
    put((now) => insert(now, made, fromRight([...now, ...made])));
    if (made.length === 1) setChosen([made[0].id]);
    else {
      setChosen([]);
      toast.success(plural(countFields(made), "{count} field added", "{count} fields added"), { id: "taken", action: { label: t("Undo"), onClick: form.undo } });
    }
    if (sketches.length > room) isFull(maxFields);
  };
  const remove = (ids: readonly number[] = chosen) => {
    if (!ids.length) return;
    // The rest of the question stays chosen, so that the slip does not close.
    const gone = controls.find((one) => one.id === ids[0]);
    const other = ids.length === 1 && gone?.kind === "Radio" ? controls.find((one) => one.kind === "Radio" && one.name === gone.name && one.id !== gone.id) : undefined;
    put((now) => now.filter((one) => !ids.includes(one.id)));
    setChosen(other ? [other.id] : []);
    if (!other) desk?.focus({ preventScroll: true });
  };
  const duplicate = () => {
    if (picked.length && !isFull(picked.length)) add(copied(picked, all));
  };
  const paste = () => {
    if (g && !isFull(clip.controls.length)) add(copied(clip.controls, all, at, clip.pages));
  };
  const toPage = (to: number, copy: boolean) => {
    if (copy) {
      if (!isFull(picked.length)) add(copied(picked, all, to));
      return;
    }
    edit(chosen, (one) => transfer(one, to, pages));
    setPage(to);
    if (chosen.length === 1) [wanted.current] = chosen;
  };
  const nudge = (dx: number, dy: number, size: boolean) => {
    const mine = picked.filter((one) => one.page === picked[0]?.page);
    if (!mine.length) return;
    const sheet = pages[mine[0].page];
    const boxes = new Map(mine.map((one) => [one.id, toPoints(one, sheet)]));
    const step = moved(around([...boxes.values()]), dx, dy, display(sheet), [], 0);
    const next = new Map(
      mine.map((one) => {
        const box = boxes.get(one.id) as Rect;
        const grown = isTick(one) ? { ...box, w: box.w + dx + dy, h: box.w + dx + dy } : { ...box, w: box.w + dx, h: box.h + dy };
        return [one.id, constrain(toPercent(size ? grown : { ...box, x: box.x + step.dx, y: box.y + step.dy }, sheet), sheet)];
      }),
    );
    place(next, `nudge-${size}-${chosen.join()}`);
  };

  const complain = (wrong: Problem) => {
    setStrict(true);
    setTrial(null);
    choose([wrong.id]);
    toast.error(t(wrong.text, { name: wrong.name }), { id: "problem" });
  };
  /** Makes the PDF, or says why it cannot be made. */
  const make = async (): Promise<Uint8Array | null> => {
    if (!base || !project) return null;
    const wrong = validate(controls, reserved);
    if (wrong) {
      complain(wrong);
      return null;
    }
    setBusy(true);
    try {
      const { buildPdf } = await import("@/engine/write");
      const bytes = await buildPdf(base.bytes, controls, { pen: browserPen, title: stemOf(project.name), language: locale() });
      setStrict(false);
      return bytes;
    } catch (error) {
      toast.error(error instanceof PdfInputError ? t(error.message) : t("Could not create the fillable PDF. Check the fields and try again."), { id: "problem" });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const outName = marked(project?.name ?? "form", t("fillable"));
  const asFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], outName, { type: "application/pdf" });
  const hasFields = !!base && (base.kept > 0 || controls.length > 0);
  const askForField = () => toast.error(t("There is no field on this form yet. Choose a kind of field and draw it on the page."), { id: "problem" });
  const download = async () => {
    if (!hasFields) return void askForField();
    const bytes = await make();
    if (bytes) save(asFile(bytes), outName);
  };
  const tryOut = async (on: boolean) => {
    if (!on) return setTrial(null);
    if (trial || busy) return;
    if (!hasFields) return void askForField();
    const bytes = await make();
    if (!bytes) return;
    // Its Undo would change the form out of sight.
    toast.dismiss("taken");
    setTrial(bytes);
  };
  const send = async () => {
    const bytes = await make();
    // The reason has been given already.
    if (!bytes) throw new DOMException("The form is not finished.", "AbortError");
    return [asFile(bytes)];
  };

  /** Asking again begins from scratch. */
  const search = () => {
    find.forget();
    setLooking(true);
    look();
    setPanel(null);
  };

  const intake = useIntake({ accept: `.pdf,${pictureTypes}`, dropText: t("Drop the page to put fields on it"), onFiles: ([file]) => void open(file) });
  const isChosen = building && picked.length > 0;
  useNudge(isChosen, nudge);
  useWayBack(".slip", () => (picked.length === 1 ? document.getElementById(controlId(picked[0].id)) : null));
  const [fileGroup, editGroup, fieldGroup] = [t("File"), t("Edit"), t("Fields")];
  useCommands([
    { id: "open", title: t("Open a file"), group: fileGroup, keys: "mod+o", run: intake.pick },
    { id: "download", title: t("Download fillable PDF"), group: fileGroup, keys: "mod+s", run: () => void download(), when: building && !busy },
    { id: "blank", title: t("Start with an empty page"), group: fileGroup, run: () => void openBlank() },
    { id: "example", title: t("Open the example"), group: fileGroup, run: () => void openExample() },
    { id: "try", title: trial ? t("Go back to building") : t("Fill it in to try it"), group: fileGroup, keys: "alt+p", run: () => void tryOut(!trial), when: !!base },
    { id: "undo", title: t("Undo"), group: editGroup, keys: "mod+z", run: form.undo, when: building && form.canUndo },
    { id: "redo", title: t("Redo"), group: editGroup, keys: ["mod+shift+z", "mod+y"], run: form.redo, when: building && form.canRedo },
    { id: "copy", title: t("Copy"), group: editGroup, keys: "mod+c", run: () => setClip({ controls: picked, pages }), when: isChosen, whileWriting: false, onlyKeys: true },
    { id: "paste", title: t("Paste"), group: editGroup, keys: "mod+v", run: paste, when: building && clip.controls.length > 0, whileWriting: false, onlyKeys: true },
    { id: "duplicate", title: t("Duplicate"), group: editGroup, keys: "mod+d", run: duplicate, when: isChosen },
    { id: "delete", title: t("Delete"), group: editGroup, keys: ["delete", "backspace"], run: () => remove(), when: isChosen },
    { id: "all", title: t("Choose all fields on this page"), group: editGroup, keys: "mod+a", run: () => setChosen(controls.filter((one) => one.page === at).map((one) => one.id)), when: building && controls.length > 0, whileWriting: false },
    { id: "name", title: t("Go to the name of the chosen field, and back"), group: editGroup, keys: "enter", when: isChosen && picked.length === 1 },
    { id: "move", title: t("Move the chosen field by one point, or by ten"), group: editGroup, keys: ["arrowright", "shift+arrowright"], when: isChosen },
    { id: "size", title: t("Make it larger or smaller"), group: editGroup, keys: ["alt+arrowright", "alt+shift+arrowright"], when: isChosen },
    {
      id: "let-go",
      title: t("Let go of a tool or a field"),
      group: editGroup,
      keys: "escape",
      run: () => {
        // An open menu closes first. It no longer does so by itself where the key has a meaning of its own.
        const menu = document.querySelector<HTMLElement>("[popover='auto']:popover-open");
        if (menu) menu.hidePopover();
        else if (tool) setTool(null);
        else if (chosen.length) setChosen([]);
        else setPanel(null);
      },
      when: building && (!!tool || chosen.length > 0 || !!panel),
      onlyKeys: true,
    },
    { id: "find", title: t("Find the boxes"), group: fieldGroup, run: search, when: building && !searching },
    { id: "take-all", title: t("Take them all"), group: fieldGroup, run: () => takePlaces(find.open), when: building && looking && find.open.length > 0 },
    { id: "sort", title: t("Sort into reading order"), group: fieldGroup, run: () => put((now) => readingOrder(now, fromRight(now))), when: building && controls.length > 1 },
    { id: "next-page", title: t("Next page"), group: fieldGroup, keys: "alt+pagedown", run: () => goTo(at + 1), when: building && at < pages.length - 1 },
    { id: "previous-page", title: t("Previous page"), group: fieldGroup, keys: "alt+pageup", run: () => goTo(at - 1), when: building && at > 0 },
    ...(Object.keys(kindLook) as Kind[]).map((kind) => ({ id: `add-${kind}`, title: t("Add a field: {kind}", { kind: t(kindLook[kind].title) }), group: fieldGroup, run: () => addByKey(kind), when: building })),
  ]);

  const lead = (
    <>
      <FileMenu
        name={project?.name ?? t("No file yet")}
        title={t("What to do with this file")}
        actions={[
          { icon: FileUp, title: t("Open a file"), run: intake.pick },
          { icon: FilePlus2, title: t("Start with an empty page"), run: () => void openBlank() },
          { icon: Umbrella, title: t("Open the example"), run: () => void openExample() },
          ...(goBack ? [{ icon: History, title: t("Go back to {name}", { name: goBack.name }), run: goBack.run }] : []),
        ]}
      />
      <ViewSwitch trying={!!trial} set={(on) => void tryOut(on)} disabled={!base || busy} />
    </>
  );
  const strip = isExample ? (
    <div className="work-strip">
      <h1>Turn a page into a form</h1>
      <p>This page is an example. Open a PDF, a scan or a photo of your own. The finder marks the places to write in, and you decide which of them become fields.</p>
      <button type="button" className="btn btn-small btn-main" onClick={intake.pick}>
        <FileUp size={18} aria-hidden="true" />
        Open your page
      </button>
    </div>
  ) : (
    <>
      <h1 className="unseen">Turn a page into a form</h1>
      {base && base.adoptable > 0 && !form.value.lifted ? (
        <div className="work-strip">
          <h2>{plural(base.kept, "This PDF has {count} field already", "This PDF has {count} fields already")}</h2>
          <p>They stay as they are, and yours are added to them. If you would rather change them too, take them over.</p>
          <button type="button" className="btn btn-small" onClick={() => void adopt().then(() => setChosen([]), () => toast.error(t("These fields cannot be taken over. They stay as they are.")))}>
            <PencilRuler size={18} aria-hidden="true" />
            Edit them too
          </button>
        </div>
      ) : null}
    </>
  );

  if (trial && project) {
    return (
      <section className="work" aria-label={t("Editor")}>
        {intake.field}
        {strip}
        <FillView
          bytes={trial}
          name={project.name}
          answers={answers}
          compact
          lead={lead}
          extra={<p className="note">This is how the finished form behaves for the people who get it. What you type here is not kept in the form itself.</p>}
        />
      </section>
    );
  }

  const tabs: { id: Panel; icon: typeof SquarePlus; title: string }[] = [
    { id: "add", icon: SquarePlus, title: t("Add") },
    { id: "fields", icon: ListOrdered, title: t("Fields") },
    { id: "edit", icon: SlidersHorizontal, title: t("Set up") },
  ];
  return (
    <section className="work work-build" aria-label={t("Editor")} data-panel={panel ?? undefined}>
      {intake.field}
      {strip}
      <div className="work-bar">
        {lead}
        <Undos history={form} />
        <PageGroup page={at} pages={pages.length} goTo={goTo} />
        <ZoomGroup zoom={(scale / real) * 100} fits={zoom === null} set={setZoom} />
      </div>

      <div className="work-tools">
        <KindTools
          tool={tool}
          pick={(kind) => {
            setTool(kind);
            setPanel(null);
          }}
          add={(kind) => {
            addByKey(kind);
            setPanel(null);
          }}
          look={search}
          looking={!!searching}
          disabled={!base}
        />
        <FieldList
          controls={controls}
          pages={pages.length}
          page={at}
          chosen={chosen}
          choose={choose}
          goTo={(next) => setPage(next)}
          change={(next) => put(() => next)}
          sort={() => put((now) => readingOrder(now, fromRight(now)))}
        />
      </div>

      <div className="desk-area">
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a page that is larger than the window is scrolled with keys */}
        <section ref={setDesk} className="work-desk" tabIndex={0} aria-label={t("The page and its fields")}>
          {base && g ? (
            <Sheet
              base={base}
              page={at}
              scale={scale}
              controls={shown}
              chosen={chosen}
              choose={setChosen}
              open={openSlip}
              tool={tool}
              preview={setDrag}
              place={(places) => place(places)}
              draw={draw}
              sketches={looking ? find.open.filter((one) => one.page === at) : []}
              take={(sketch) => takePlaces([sketch])}
            />
          ) : failed ? (
            <div className="work-problem" role="alert">
              <p>The example could not be made. Open a page of your own instead.</p>
              <button type="button" className="btn" onClick={intake.pick}>
                Open your page
              </button>
            </div>
          ) : (
            <div className="sheet sheet-wait">
              <p role="status">Opening PDF…</p>
            </div>
          )}
        </section>
        {opening && base ? (
          <div className="desk-note">
            <p role="status">{t("Opening {name}…", { name: opening })}</p>
          </div>
        ) : base ? (
          <Note tool={tool} release={() => setTool(null)} find={find} looking={looking} begun={controls.some(isField)} page={at} take={(only) => takePlaces(only === undefined ? find.open : find.open.filter((one) => one.page === only))} rubOut={() => {
            find.forget();
            setLooking(false);
          }} />
        ) : null}
      </div>

      <aside className="work-side" aria-label={t("Set up the chosen field")}>
        <Slip
          controls={controls}
          chosen={picked}
          pages={pages}
          problem={problem}
          kept={base && !form.value.lifted ? base.kept : 0}
          edit={edit}
          choose={choose}
          arrange={(how: Alignment) => put((now) => arrange(now, chosen, how))}
          duplicate={duplicate}
          remove={remove}
          addButton={(button) => (isFull() ? undefined : add([anotherButton(button, all)]))}
          toPage={toPage}
          setKind={(kind) => edit(chosen, (one) => asKind(one, kind, all))}
        />
        <SendMenu like={{ name: outName, type: "application/pdf" }} make={send} className="btn btn-small" disabled={!hasFields || busy} />
        <SavedNote draft={draft} />
      </aside>

      <div className="work-main">
        <div className="work-tabs">
          {tabs.map(({ id, icon: Icon, title }) => (
            <button key={id} type="button" aria-expanded={panel === id} onClick={() => setPanel(panel === id ? null : id)}>
              <Icon size={20} aria-hidden="true" />
              <span>{title}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-main" onClick={() => void download()} disabled={!base || busy}>
          <Download size={18} aria-hidden="true" />
          {busy ? t("Creating fillable PDF…") : t("Download fillable PDF")}
        </button>
      </div>
    </section>
  );
}
