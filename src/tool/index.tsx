"use client";
import { plural, rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { SampleCanvas } from "./sample-canvas";
import { fieldLabel, choiceLabel } from "./sample";
import {
  useState,
  useRef,
  useEffect,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Eye,
  Pencil,
  FileText,
  ListFilter,
  Minus,
  Plus,
  Redo2,
  TextCursorInput,
  Trash2,
  Undo2,
  AlignLeft,
} from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Work, UploadFile, Save, Field, save, describe } from "./ui";
import {
  transfer,
  round,
  constrain,
  display,
  example,
  exportPdf,
  inspect,
  newControl,
  options,
  unique,
  validate,
  kinds,
  type Rect,
  type Control,
  type Geometry,
  type FieldPresentation,
  PdfInputError,
  type Kind,
} from "./forms";
import "./editor.css";

type Project = {
  sample: boolean;
  doc: PDFDocumentProxy;
  bytes: Uint8Array;
  pages: Geometry[];
  reserved: string[];
  name: string;
};
const icons = {
  Text: TextCursorInput,
  Paragraph: AlignLeft,
  Checkbox: CheckSquare,
  Dropdown: ListFilter,
};
const dispose = (doc: PDFDocumentProxy) =>
  void doc.loadingTask.destroy().catch(() => {});
async function openPdf(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch {
    await task.destroy().catch(() => {});
    throw new PdfInputError(
      "Unable to preview this PDF. Choose an unencrypted PDF with valid pages.",
    );
  }
}
function PageCanvas({ doc, page }: { doc: PDFDocumentProxy; page: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("Rendering page…");
  useEffect(() => {
    let dead = false,
      job: RenderTask | undefined;
    async function render() {
      try {
        const pdfPage = await doc.getPage(page + 1);
        if (dead) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const viewport = pdfPage.getViewport({
          scale: 1950 / Math.max(base.width, base.height),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        job = pdfPage.render({ canvas, viewport, background: "#ffffff" });
        await job.promise;
        const visible = ref.current;
        if (dead || !visible) return;
        visible.width = canvas.width;
        visible.height = canvas.height;
        visible.getContext("2d")!.drawImage(canvas, 0, 0);
        pdfPage.cleanup();
        setStatus("");
      } catch {
        if (!dead)
          setStatus("Could not render this page. Try a different PDF.");
      }
    }
    void render();
    return () => {
      dead = true;
      job?.cancel();
    };
  }, [doc, page]);
  return (
    <>
      <canvas
        ref={ref}
        translate="no"
        aria-label={t("Page {number}", { number: page + 1 })}
        data-ready={!status}
      />
      {status && (
        <div className="ff-status" role="status" translate="no">
          {t(status)}
        </div>
      )}
    </>
  );
}

function Layout({
  project,
  fields,
  page,
  active,
  choose,
  edit,
  zoom,
  preview,
}: {
  project: Project;
  fields: Control[];
  page: number;
  active: number;
  choose: (id: number) => void;
  edit: (items: Control[]) => void;
  zoom: number;
  preview: PDFDocumentProxy | null;
}) {
  const parent = useRef<HTMLDivElement>(null);
  const lang = useLocale();
  const drag = useRef<{
    item: Control;
    resize: boolean;
    startX: number;
    startY: number;
  } | null>(null);
  const [ghost, setGhost] = useState<Control | null>(null);
  const dims = display(project.pages[page]);
  function start(e: PointerEvent<HTMLButtonElement>, item: Control) {
    if (e.button !== 0 || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    choose(item.id);
    const resize = (e.target as HTMLElement).closest(".ff-grip") !== null;
    drag.current = { item, resize, startX: e.clientX, startY: e.clientY };
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = parent.current!.getBoundingClientRect();
    const dx = ((e.clientX - d.startX) * 100) / b.width,
      dy = ((e.clientY - d.startY) * 100) / b.height;
    const s = d.item;
    const next = d.resize
      ? {
          ...s,
          w: Math.min(100 - s.x, s.w + dx),
          h: Math.min(100 - s.y, s.h + dy),
        }
      : { ...s, x: s.x + dx, y: s.y + dy };
    setGhost({ ...s, ...constrain(next, project.pages[page]) });
  }
  function end() {
    if (ghost) edit(fields.map((f) => (f.id === ghost.id ? ghost : f)));
    setGhost(null);
    drag.current = null;
  }
  function key(e: KeyboardEvent<HTMLButtonElement>, item: Control) {
    if (e.key === "Escape") {
      drag.current = null;
      setGhost(null);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      edit(fields.filter((f) => f.id !== item.id));
      choose(0);
      return;
    }
    const x = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const y = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    if (!x && !y) return;
    e.preventDefault();
    const delta = e.shiftKey ? 8 : 1;
    choose(item.id);
    const dx = (x * delta * 100) / dims.width;
    const dy = (y * delta * 100) / dims.height;
    const rect = constrain(
      e.altKey
        ? {
            ...item,
            w: Math.min(100 - item.x, item.w + dx),
            h: Math.min(100 - item.y, item.h + dy),
          }
        : { ...item, x: item.x + dx, y: item.y + dy },
      project.pages[page],
    );
    edit(fields.map((f) => (f.id === item.id ? { ...f, ...rect } : f)));
  }
  const width = zoom
    ? zoom + "%"
    : "min(100%, " +
      Math.max(425, Math.min(1100, (725 * dims.width) / dims.height)) +
      "px)";
  return (
    <section className="ff-scroll" tabIndex={0} aria-label="PDF workspace">
      <div
        className="ff-page"
        style={{ width, aspectRatio: dims.width + "/" + dims.height }}
        ref={parent}
      >
        {project.sample && !preview && lang !== "en" ? (
          <SampleCanvas page={page} />
        ) : (
          <PageCanvas
            doc={preview ?? project.doc}
            page={page}
            key={preview ? "preview" : "edit"}
          />
        )}
        {!preview &&
          fields
            .filter((f) => f.page === page)
            .map((item) => {
              const f = ghost?.id === item.id ? ghost : item;
              const label = fieldLabel(f, t);
              return (
                <button
                  type="button"
                  className="ff-field"
                  translate="no"
                  title={f.tooltip || label}
                  key={f.id}
                  aria-label={t("Edit {name}", { name: label })}
                  aria-pressed={active === f.id}
                  style={{
                    left: f.x + "%",
                    top: f.y + "%",
                    width: f.w + "%",
                    height: f.h + "%",
                  }}
                  onClick={() => choose(f.id)}
                  onPointerDown={(e) => start(e, f)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={() => {
                    drag.current = null;
                    setGhost(null);
                  }}
                  onKeyDown={(e) => key(e, f)}
                >
                  <span
                    style={{
                      flex: 1,
                      textAlign: f.align || "left",
                      ...(f.value && f.kind !== "Checkbox"
                        ? {
                            fontSize: (f.font * 100) / dims.width + "cqw",
                            whiteSpace:
                              f.kind === "Paragraph" ? "pre-wrap" : "nowrap",
                            overflowWrap: "anywhere",
                          }
                        : {}),
                    }}
                    className={
                      "ff-label" + (f.kind === "Checkbox" ? " ff-check" : "")
                    }
                  >
                    {f.kind === "Checkbox" ? (
                      f.value ? (
                        <Check />
                      ) : null
                    ) : (
                      (f.kind === "Dropdown" ? choiceLabel(f, f.value, t) : f.value) || label || t(f.kind)
                    )}
                  </span>
                  {f.kind === "Dropdown" && <ChevronDown size={15} />}
                  {active === f.id && (
                    <span className="ff-grip" aria-hidden="true" />
                  )}
                </button>
              );
            })}
      </div>
    </section>
  );
}

// An edit to one line must not turn the other translated defaults into
// user data, or translate newly typed choices that happen to be UI words.
function changeChoices(field: Control, input: string): Partial<Control> {
  const lines = input.split("\n");
  const defaults = new Map<string, string>();
  for (const key of field.choiceKeys ?? []) {
    const label = t(key);
    if (lines.includes(label) && (label === key || !lines.includes(key))) {
      defaults.set(label, key);
    }
  }
  const choices = lines.map((line) => defaults.get(line) ?? line).join("\n");
  return {
    choices,
    choiceKeys: [...defaults.values()],
    value: options({ ...field, choices }).includes(field.value) ? field.value : "",
  };
}

function Inspector({
  f,
  dims,
  update,
  pages,
  send,
}: {
  f: Control;
  dims: Geometry;
  update: (v: Partial<Control>) => void;
  pages: Geometry[];
  send: (page: number, copy: boolean) => void;
}) {
  const [destination, setDestination] = useState(f.page ? 0 : 1);
  const size = display(dims);
  const coords: [keyof Rect, string, number][] = [
    ["x", "Left", size.width],
    ["y", "Top", size.height],
    ["w", "Width", size.width],
    ["h", "Height", size.height],
  ];
  const label = f.kind === "Paragraph" ? "Initial paragraph" : "Initial text";
  return (
    <div className="stack ff-inspect">
      <Field label="Field name">
        <input
          className="field"
          maxLength={90}
          placeholder="Unique field name"
          value={fieldLabel(f, t)}
          onChange={(e) => update({ name: e.target.value, nameKey: undefined })}
        />
      </Field>
      {f.kind === "Checkbox" ? (
        <label className="row">
          <input
            type="checkbox"
            checked={!!f.value}
            onChange={(e) =>
              update({ value: e.target.checked ? "checked" : "" })
            }
          />
          Checked by default
        </label>
      ) : (
        <>
          {f.kind === "Dropdown" ? (
            <>
              <Field label="Choices · one per line">
                <textarea
                  rows={3}
                  maxLength={2500}
                  value={f.choices.split("\n").map((key) => choiceLabel(f, key, t)).join("\n")}
                  translate="no"
                  className="field"
                  onChange={(e) => update(changeChoices(f, e.target.value))}
                />
              </Field>
              <Field label="Initial choice">
                <select
                  className="field"
                  value={f.value}
                  onChange={(e) => update({ value: e.target.value })}
                >
                  <option value="">None</option>
                  {options(f).map((o) => (
                    <option key={o} value={o} translate="no">
                      {choiceLabel(f, o, t)}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : (
            <Field label={label}>
              {f.kind === "Paragraph" ? (
                <textarea
                  rows={3}
                  className="field"
                  value={f.value}
                  maxLength={3000}
                  translate="no"
                  onChange={(e) => update({ value: e.target.value })}
                />
              ) : (
                <input
                  className="field"
                  value={f.value}
                  maxLength={500}
                  placeholder="Leave blank for the recipient"
                  onChange={(e) => update({ value: e.target.value })}
                />
              )}
            </Field>
          )}
          <label className="bench-field">
            <span className="row bench-space">
              Text size <output translate="no">{f.font} {t("pt")}</output>
            </span>
            <input
              type="range"
              min={6}
              max={36}
              value={f.font}
              onChange={(e) => update({ font: +e.target.value })}
            />
          </label>
        </>
      )}
      <div className="row bench-space">
        <label className="row">
          <input
            type="checkbox"
            checked={f.required}
            disabled={f.readOnly}
            onChange={(e) => update({ required: e.target.checked })}
          />
          Required
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={f.outline}
            onChange={(e) => update({ outline: e.target.checked })}
          />
          Border
        </label>
      </div>
      <details className="ff-options">
        <summary>Field options</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <Field label="Tooltip">
            <input
              className="field"
              translate="no"
              maxLength={200}
              placeholder={fieldLabel(f, t)}
              value={f.tooltip ?? ""}
              onChange={(e) => update({ tooltip: e.target.value })}
            />
          </Field>
          {(f.kind === "Text" || f.kind === "Paragraph") && (
            <div className="bench-duo">
              <Field label="Alignment">
                <select
                  className="field"
                  value={f.align || "left"}
                  onChange={(e) =>
                    update({ align: e.target.value as Control["align"] })
                  }
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </Field>
              <Field label="Character limit">
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={32767}
                  placeholder="No limit"
                  value={f.limit ?? ""}
                  onChange={(e) =>
                    update({
                      limit: e.target.value
                        ? e.target.valueAsNumber
                        : undefined,
                    })
                  }
                />
              </Field>
            </div>
          )}
          <label className="row">
            <input
              type="checkbox"
              checked={!!f.readOnly}
              onChange={(e) =>
                update({ readOnly: e.target.checked, required: false })
              }
            />
            Read only
          </label>
        </div>
      </details>
      <details>
        <summary>Position and size · pt</summary>
        <div className="bench-duo" style={{ marginTop: 10 }}>
          {coords.map(([key, title, denom]) => {
            const initial = round((f[key] * denom) / 100);
            return (
              <Field label={title} key={key}>
                <input
                  className="field"
                  type="number"
                  min={0}
                  max={denom}
                  step={0.5}
                  defaultValue={initial}
                  key={initial}
                  onBlur={(e) => {
                    const v = e.target.valueAsNumber;
                    if (Number.isFinite(v))
                      update(
                        constrain({ ...f, [key]: (v / denom) * 100 }, dims),
                      );
                    e.target.value = String(initial);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              </Field>
            );
          })}
        </div>
        {pages.length > 1 && (
          <div className="stack" style={{ marginTop: 10 }}>
            <Field label="Destination page">
              <select
                className="field"
                value={destination}
                onChange={(e) => setDestination(+e.target.value)}
              >
                {pages.map((_, index) =>
                  index === f.page ? null : (
                    <option key={index} value={index} translate="no">
                      {t("Page {number}", { number: index + 1 })}
                    </option>
                  ),
                )}
              </select>
            </Field>
            <div className="bench-duo">
              <button
                type="button"
                className="btn"
                onClick={() => send(destination, false)}
              >
                Move to page
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => send(destination, true)}
              >
                Copy to page
              </button>
            </div>
          </div>
        )}
      </details>
    </div>
  );
}

// The field name can be an interface word, contain quotation marks or
// have a different reading direction from the validation message.
function validationMessage(message: string) {
  if (!message) return null;
  const opening = message.indexOf("“");
  const closing = message.lastIndexOf("”");
  if (opening < 0 || closing <= opening) return <span translate="no">{t(message)}</span>;
  const name = message.slice(opening + 1, closing);
  const key = message.slice(0, opening + 1) + "{name}" + message.slice(closing);
  const [before, after] = t(key, { name: "\uFFFC" }).split("\uFFFC");
  return (
    <span translate="no">
      {before}<bdi>{name}</bdi>{after}
    </span>
  );
}

// Snapshot localized defaults before any asynchronous PDF work. Switching
// languages while an export runs must not mix languages within a document.
async function preparePdf(project: Project, fields: Control[], lang: string) {
  const copy = { lang, rtl: rtl(), word: t };
  const presentation = new Map<number, FieldPresentation>();
  for (const field of fields) {
    const choices = new Map<string, string>();
    for (const key of field.choiceKeys ?? []) {
      const display = t(key);
      if (display !== key) choices.set(key, display);
    }
    presentation.set(field.id, { label: fieldLabel(field, t).trim(), choices });
  }
  const bytes = project.sample && lang !== "en"
    ? (await example(copy)).bytes
    : project.bytes;
  return exportPdf(bytes, fields, presentation, copy);
}

function exportError(error: unknown) {
  if (error instanceof PdfInputError) return error.message;
  return /WinAnsi|encod/i.test(describe(error))
    ? "Use Western European characters in initial values and dropdown options. The standard PDF font cannot encode some of this text."
    : "Could not create the fillable PDF. Check the fields and try again.";
}

export default function FormForge() {
  const lang = useLocale();
  const [project, setProject] = useState<Project | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<{
    doc: PDFDocumentProxy;
    bytes: Uint8Array;
    lang: string;
  } | null>(null);
  const [fields, setFields] = useState<Control[]>([]);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [active, select] = useState(0);
  const [operation, setBusy] = useState("Opening sample…");
  const busy = operation || (previewing && preview?.lang !== lang ? "Creating fillable PDF…" : "");
  const [error, setError] = useState("");
  const [past, setPast] = useState<Control[][]>([]);
  const [future, setFuture] = useState<Control[][]>([]);
  const [version, setVersion] = useState(0);
  const request = useRef(0),
    serial = useRef(1000);
  const doc = useRef<PDFDocumentProxy | null>(null);
  const problem = validate(fields, project?.reserved || [], (f) => fieldLabel(f, t));

  useEffect(() => {
    if (!previewing || !project) return;
    setPreview(null);
    if (problem) {
      setPreviewing(false);
      return;
    }
    let cancelled = false;
    let rendered: PDFDocumentProxy | undefined;
    async function renderPreview(source: Project) {
      try {
        const bytes = await preparePdf(source, fields, lang);
        if (cancelled) return;
        rendered = await openPdf(bytes);
        if (cancelled) dispose(rendered);
        else setPreview({ doc: rendered, bytes, lang });
      } catch (e) {
        if (!cancelled) {
          setPreviewing(false);
          setPreview(null);
          setError(exportError(e));
        }
      }
    }
    void renderPreview(project);
    return () => {
      cancelled = true;
      if (rendered) dispose(rendered);
    };
  }, [fields, lang, previewing, project, problem]);

  function closePreview() {
    setPreviewing(false);
    setPreview(null);
  }

  async function open(file?: File) {
    const ticket = ++request.current;
    setBusy(file ? "Opening PDF…" : "Opening sample…");
    setError("");
    try {
      if (file && file.size > 40 * 1024 * 1024)
        throw new PdfInputError("Choose a PDF under 40 MB.");
      const data = file
        ? { bytes: new Uint8Array(await file.arrayBuffer()), fields: [] }
        : await example();
      if (ticket !== request.current) return;
      const meta = await inspect(data.bytes);
      const pdf = await openPdf(data.bytes);
      if (ticket !== request.current) {
        dispose(pdf);
        return;
      }
      if (doc.current) dispose(doc.current);
      doc.current = pdf;
      closePreview();
      setVersion(ticket);
      setProject({
        doc: pdf,
        sample: !file,
        name: file?.name || "Registration · Sample",
        bytes: data.bytes,
        ...meta,
      });
      setFields(data.fields);
      select(data.fields[0]?.id || 0);
      setZoom(0);
      setPage(0);
      setPast([]);
      setFuture([]);
    } catch (e) {
      if (ticket === request.current) {
        setError(e instanceof PdfInputError ? e.message : "Unable to open this file.");
      }
    } finally {
      if (ticket === request.current) setBusy("");
    }
  }
  useEffect(() => {
    void open();
    return () => {
      request.current++;
      if (doc.current) dispose(doc.current);
    };
  }, []);
  const selected = fields.find((f) => f.page === page && f.id === active);
  function replace(file?: File) {
    if (busy && project) return;
    if (
      !past.length ||
      window.confirm(t("Replace the current PDF and discard your field edits?"))
    )
      void open(file);
  }
  function edit(next: Control[]) {
    setError("");
    setFuture([]);
    setPast((history) => history.slice(-59).concat([fields]));
    setFields(next);
  }
  function undo(redo: boolean) {
    const source = redo ? future : past;
    const next = source.at(-1);
    if (!next) return;
    if (redo) {
      setFuture(future.slice(0, -1));
      setPast([...past, fields]);
    } else {
      setPast(past.slice(0, -1));
      setFuture([...future, fields]);
    }
    const focus =
      next.find((f) => !fields.includes(f)) ||
      next.find((f) => f.id === active);
    if (focus) {
      setPage(focus.page);
      select(focus.id);
    } else select(0);
    setFields(next);
    setError("");
  }
  function changePage(p: number) {
    setPage(p);
    select(fields.find((f) => f.page === p)?.id || 0);
  }
  function add(kind: Kind, copy?: Control, destination = page) {
    if (!project) return;
    if (fields.length >= 250) {
      setError("Up to 250 new fields per document.");
      return;
    }
    const id = serial.current++;
    const g = project.pages[page];
    const f = copy
      ? {
          ...copy,
          id,
          name: unique(copy.name, fields, project.reserved),
          ...(destination === page
            ? constrain({ ...copy, x: copy.x + 1, y: copy.y + copy.h + 1 }, g)
            : {}),
        }
      : newControl(id, page, kind, g, fields, project.reserved);
    if (copy && !copy.name.trim()) f.nameKey = "Field";
    edit([...fields, f]);
    setPage(destination);
    select(id);
  }
  async function output(showPreview: boolean) {
    if (!project || problem || busy) return;
    if (showPreview) {
      setError("");
      if (previewing) closePreview();
      else setPreviewing(true);
      return;
    }
    const ticket = request.current;
    setError("");
    setBusy("Creating fillable PDF…");
    try {
      const base = project.sample ? t(project.name) : project.name.replace(/\.pdf$/i, "");
      const filename = base + "-" + t("fillable") + ".pdf";
      const pdf = preview?.bytes ?? (await preparePdf(project, fields, lang));
      if (ticket !== request.current) return;
      save(pdf, filename, "application/pdf");
    } catch (e) {
      setError(exportError(e));
    } finally {
      setBusy("");
    }
  }
  const actions = (
    <>
      <UploadFile
        label="Open PDF"
        accept=".pdf,application/pdf"
        onFile={replace}
      />
      <Save
        onClick={() => void output(false)}
        disabled={!project || !fields.length || !!busy || !!problem}
      >
        Export fillable PDF
      </Save>
    </>
  );
  return (
    <Work
      title="Fillable PDF editor"
      subtitle="Place interactive fields on a PDF and keep the original pages."
      onFile={replace}
      reset={() => replace()}
      error={error ? <span translate="no">{t(error)}</span> : validationMessage(problem)}
      actions={actions}
    >
      {busy && (
        <p className="bench-tip" role="status" translate="no">
          {t(busy)}
        </p>
      )}
      {project && (
        <div className="bench-grid ff" inert={!!busy}>
          <div className="panel ff-document">
            <div className="row ff-title bench-space">
              <span className="row">
                <FileText size={17} />
                <strong translate="no">{project.sample ? t(project.name) : project.name}</strong>
              </span>
              <div className="row ff-compact">
                <button
                  type="button"
                  className="btn ff-preview"
                  aria-pressed={!!preview}
                  disabled={!fields.length || !!problem}
                  onClick={() => void output(true)}
                >
                  {preview ? <Pencil size={16} /> : <Eye size={16} />}
                  {preview ? "Edit" : "Preview"}
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Undo"
                  disabled={!past.length || !!preview}
                  onClick={() => undo(false)}
                >
                  <Undo2 size={16} />
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Redo"
                  disabled={!future.length || !!preview}
                  onClick={() => undo(true)}
                >
                  <Redo2 size={16} />
                </button>
              </div>
            </div>
            <div className="row ff-toolbar bench-space">
              <div className="row ff-compact">
                <button
                  type="button"
                  className="btn"
                  aria-label="Previous page"
                  disabled={!page}
                  onClick={() => changePage(page - 1)}
                >
                  <ArrowLeft size={16} />
                </button>
                <select
                  className="field"
                  aria-label="PDF page"
                  value={page}
                  onChange={(e) => changePage(+e.target.value)}
                >
                  {project.pages.map((_, p) => (
                    <option key={p} value={p} translate="no">
                      {t("Page {number} / {total}", { number: p + 1, total: project.pages.length })}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn"
                  aria-label="Next page"
                  disabled={page === project.pages.length - 1}
                  onClick={() => changePage(page + 1)}
                >
                  <ArrowRight size={16} />
                </button>
              </div>
              <div className="row ff-compact">
                <button
                  type="button"
                  className="btn"
                  aria-label="Zoom out"
                  onClick={() => setZoom(Math.max(50, (zoom || 100) - 25))}
                  disabled={zoom === 50}
                >
                  <Minus size={16} />
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Reset zoom"
                  onClick={() => setZoom(0)}
                >
                  {zoom ? zoom + "%" : "Fit"}
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Zoom in"
                  onClick={() => setZoom(Math.min(250, (zoom || 100) + 25))}
                  disabled={zoom === 250}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
            <Layout
              project={project}
              preview={preview?.lang === lang ? preview.doc : null}
              fields={fields}
              page={page}
              active={active}
              choose={select}
              edit={edit}
              zoom={zoom}
              key={version + "-" + page}
            />
            <p className="muted ff-tip">
              {preview
                ? "Preview of the exported PDF. Use a PDF reader to fill in the fields."
                : "Drag a field or use arrow keys to move it. Resize with the corner handle or Alt + arrows. Hold Shift for larger steps."}
            </p>
          </div>
          <aside className="stack">
            {preview ? (
              <section className="panel stack">
                <h2>Preview</h2>
                <p className="muted">
                  Check all pages before exporting. This preview shows the
                  initial values without editing guides.
                </p>
                <button
                  type="button"
                  className="btn"
                  onClick={closePreview}
                >
                  Back to editing
                </button>
              </section>
            ) : (
              <>
                <section className="panel stack">
                  <h2>Add a field</h2>
                  <div className="bench-duo">
                    {kinds.map((kind) => {
                      const Icon = icons[kind];
                      return (
                        <button
                          type="button"
                          key={kind}
                          className="btn ff-add"
                          onClick={() => add(kind)}
                        >
                          <Icon size={16} />
                          {kind}
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="panel stack">
                  <div className="row bench-space">
                    <h2>Fields</h2>
                    <span className="eyebrow" translate="no">{t("{count} total", { count: fields.length })}</span>
                  </div>
                  {!!fields.length && (
                    <select
                      className="field"
                      aria-label="Select a field"
                      value={selected?.id || 0}
                      onChange={(e) => {
                        const item = fields.find(
                          (f) => f.id === +e.target.value,
                        );
                        if (item) {
                          setPage(item.page);
                          select(item.id);
                        }
                      }}
                    >
                      <option value={0} disabled>
                        Choose a field
                      </option>
                      {fields.map((f) => (
                        <option key={f.id} value={f.id} translate="no">
                          {f.page + 1} · {fieldLabel(f, t)} ({t(f.kind)})
                        </option>
                      ))}
                    </select>
                  )}
                  {selected ? (
                    <>
                      <Inspector
                        f={selected}
                        key={active + "-" + page}
                        dims={project.pages[page]}
                        pages={project.pages}
                        send={(target, copy) => {
                          const moved = transfer(
                            selected,
                            target,
                            project.pages,
                          );
                          if (copy) add(selected.kind, moved, target);
                          else {
                            edit(
                              fields.map((f) => (f.id === active ? moved : f)),
                            );
                            setPage(target);
                          }
                        }}
                        update={(patch) =>
                          edit(
                            fields.map((f) =>
                              f.id === active ? { ...f, ...patch } : f,
                            ),
                          )
                        }
                      />
                      <div className="bench-duo">
                        <button
                          type="button"
                          className="btn"
                          onClick={() => add(selected.kind, selected)}
                        >
                          <Copy size={14} />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            edit(fields.filter((f) => f.id !== active));
                            select(0);
                          }}
                        >
                          <Trash2 size={14} />
                          Delete
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="muted">
                      Add a control above, then drag it into position on this
                      page.
                    </p>
                  )}
                </section>
              </>
            )}
            {project.reserved.length > 0 && (
              <p className="bench-tip" translate="no">
                {plural(project.reserved.length,
                  "{count} existing field kept. Only new fields can be edited here.",
                  "{count} existing fields kept. Only new fields can be edited here.")}
              </p>
            )}
            <p className="muted ff-note">
              PDFs up to 40 MB and 300 pages. Encrypted PDFs, XFA forms and
              signature fields are unsupported. Use a PDF reader that supports
              interactive forms to fill and save your copy.
            </p>
          </aside>
        </div>
      )}
    </Work>
  );
}
