"use client";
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
  clamp,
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
  type Kind,
} from "./forms";
import "./editor.css";

type Project = {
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
    throw Error(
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
        aria-label={"Page " + (page + 1)}
        data-ready={!status}
      />
      {status && (
        <div className="ff-status" role="status">
          {status}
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
}: {
  project: Project;
  fields: Control[];
  page: number;
  active: number;
  choose: (id: number) => void;
  edit: (items: Control[]) => void;
  zoom: number;
}) {
  const parent = useRef<HTMLDivElement>(null);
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
    const rect = constrain(
      {
        ...item,
        x: item.x + (x * delta * 100) / dims.width,
        y: item.y + (y * delta * 100) / dims.height,
      },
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
    <div className="ff-scroll">
      <div
        className="ff-page"
        style={{ width, aspectRatio: dims.width + "/" + dims.height }}
        ref={parent}
      >
        <PageCanvas doc={project.doc} page={page} key={page} />
        {fields
          .filter((f) => f.page === page)
          .map((item) => {
            const f = ghost?.id === item.id ? ghost : item;
            return (
              <button
                type="button"
                className="ff-field"
                key={f.id}
                aria-label={"Edit " + f.name}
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
                  className={
                    "ff-label" + (f.kind === "Checkbox" ? " ff-check" : "")
                  }
                >
                  {f.kind === "Checkbox" ? (
                    f.value ? (
                      <Check />
                    ) : null
                  ) : (
                    f.value || f.name || f.kind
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
    </div>
  );
}

function Inspector({
  f,
  dims,
  update,
}: {
  f: Control;
  dims: Geometry;
  update: (v: Partial<Control>) => void;
}) {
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
          value={f.name}
          onChange={(e) => update({ name: e.target.value })}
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
                  value={f.choices}
                  className="field"
                  onChange={(e) =>
                    update({ choices: e.target.value, value: "" })
                  }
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
                    <option key={o}>{o}</option>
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
              Text size <output>{f.font} pt</output>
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
      </details>
    </div>
  );
}

export default function FormForge() {
  const [project, setProject] = useState<Project | null>(null);
  const [fields, setFields] = useState<Control[]>([]);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [active, select] = useState(0);
  const [busy, setBusy] = useState("Opening sample…");
  const [error, setError] = useState("");
  const [past, setPast] = useState<Control[][]>([]);
  const [future, setFuture] = useState<Control[][]>([]);
  const [version, setVersion] = useState(0);
  const request = useRef(0),
    serial = useRef(1000);
  const doc = useRef<PDFDocumentProxy | null>(null);

  async function open(file?: File) {
    const ticket = ++request.current;
    setBusy(file ? "Opening PDF…" : "Opening sample…");
    setError("");
    try {
      if (file && file.size > 40 * 1024 * 1024)
        throw Error("Choose a PDF under 40 MB.");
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
      setVersion(ticket);
      setProject({
        doc: pdf,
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
      if (ticket === request.current) setError(describe(e));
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
  const problem = validate(fields, project?.reserved || []);
  function replace(file?: File) {
    if (busy && project) return;
    if (
      !past.length ||
      window.confirm("Replace the current PDF and discard your field edits?")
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
  function add(kind: Kind, copy?: Control) {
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
          ...constrain({ ...copy, x: copy.x + 1, y: copy.y + copy.h + 1 }, g),
        }
      : newControl(id, page, kind, g, fields, project.reserved);
    edit([...fields, f]);
    select(id);
  }
  async function download() {
    if (!project || problem || busy) return;
    setError("");
    setBusy("Creating fillable PDF…");
    try {
      const pdf = await exportPdf(project.bytes, fields);
      save(
        pdf,
        project.name.replace(/\.pdf$/i, "") + "-fillable.pdf",
        "application/pdf",
      );
    } catch (e) {
      const detail = describe(e);
      setError(
        /WinAnsi|encod/i.test(detail)
          ? "Use Western European characters in initial values and dropdown options. The standard PDF font cannot encode some of this text."
          : detail,
      );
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
        onClick={download}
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
      error={error || problem}
      actions={actions}
    >
      {busy && (
        <p className="bench-tip" role="status">
          {busy}
        </p>
      )}
      {project && (
        <div className="bench-grid ff" inert={!!busy}>
          <div className="panel ff-document">
            <div className="row ff-title bench-space">
              <span className="row">
                <FileText size={17} />
                <strong>{project.name}</strong>
              </span>
              <div className="row ff-compact">
                <button
                  type="button"
                  className="btn"
                  aria-label="Undo"
                  disabled={!past.length}
                  onClick={() => undo(false)}
                >
                  <Undo2 size={16} />
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Redo"
                  disabled={!future.length}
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
                    <option key={p} value={p}>
                      Page {p + 1} / {project.pages.length}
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
              fields={fields}
              page={page}
              active={active}
              choose={select}
              edit={edit}
              zoom={zoom}
              key={version + "-" + page}
            />
            <p className="muted ff-tip">
              Drag fields to move them. Resize with the corner handle or use
              arrow keys to nudge a selected box. Blue shading is an editing
              guide.
            </p>
          </div>
          <aside className="stack">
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
                <span className="eyebrow">{fields.length} total</span>
              </div>
              {!!fields.length && (
                <select
                  className="field"
                  aria-label="Select a field"
                  value={selected?.id || 0}
                  onChange={(e) => {
                    const item = fields.find((f) => f.id === +e.target.value);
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
                    <option key={f.id} value={f.id}>
                      {f.page + 1} · {f.name} ({f.kind})
                    </option>
                  ))}
                </select>
              )}
              {selected ? (
                <>
                  <Inspector
                    f={selected}
                    key={active}
                    dims={project.pages[page]}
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
                  Add a control above, then drag it into position on this page.
                </p>
              )}
            </section>
            {project.reserved.length > 0 && (
              <p className="bench-tip">
                {project.reserved.length} existing fields kept. Only new fields
                can be edited here.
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
