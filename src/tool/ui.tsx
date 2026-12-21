import { useRef, type ReactNode } from "react";
import { Upload, Download, RotateCcw } from "lucide-react";
import "./workspace.css";
export function Work({
  title,
  subtitle,
  actions,
  children,
  onFile,
  reset,
  error,
}: {
  title: string;
  subtitle: string;
  actions: ReactNode;
  children: ReactNode;
  onFile?: (file: File) => void;
  reset: () => void;
  error: ReactNode;
}) {
  return (
    <section
      className="bench stack"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) onFile?.(f);
      }}
    >
      <div className="row bench-head">
        <div>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={reset}
          title="Restore sample"
        >
          <RotateCcw size={15} />
          Sample
        </button>
        {actions}
      </div>
      {error && (
        <p className="bench-error" role="alert">
          {error}
        </p>
      )}
      {children}
    </section>
  );
}
export function UploadFile({
  label,
  accept,
  onFile,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        aria-label={label}
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) onFile(f);
        }}
      />
      <button
        type="button"
        className="btn"
        onClick={() => ref.current?.click()}
      >
        <Upload size={16} />
        {label}
      </button>
    </>
  );
}
export function Save({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="btn primary"
      onClick={onClick}
      disabled={disabled}
    >
      <Download size={16} />
      {children}
    </button>
  );
}
export function save(
  data: Blob | string | Uint8Array,
  name: string,
  type = "application/octet-stream",
) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(
    data instanceof Blob
      ? data
      : new Blob([typeof data === "string" ? data : new Uint8Array(data)], {
          type,
        }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function png(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (blob) save(blob, name + ".png");
  });
}
export const images = "image/png,image/jpeg,image/webp";
export async function imageFile(file: File, limit = 2600) {
  if (!images.split(",").includes(file.type) || file.size > 32e6)
    throw Error("Use a PNG, JPG or WebP under 32 MB.");
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, limit / Math.max(image.width, image.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(image.width * scale));
    c.height = Math.max(1, Math.round(image.height * scale));
    c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
    return c;
  } finally {
    image.close();
  }
}
export function range(x: number, min: number, max: number) {
  return Math.min(max, Math.max(min, x));
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="bench-field">
      {label}
      {children}
    </label>
  );
}
export function Tabs({
  active,
  choose,
  items,
}: {
  active: string;
  choose: (v: string) => void;
  items: string[];
}) {
  return (
    <div className="seg">
      {items.map((i) => (
        <button
          type="button"
          aria-pressed={i === active}
          key={i}
          onClick={() => choose(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
export function describe(e: unknown) {
  return e instanceof Error ? e.message : "Unable to open this file.";
}
